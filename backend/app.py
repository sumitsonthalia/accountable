"""The FastAPI app: request models with their validation, the routes in spec §5, and the
404, 409 and 422 handlers. Each route is a short function that calls logic.py inside one
transaction, which commits before the response is sent (R-RUN-5)."""

import re
from collections.abc import Callable
from contextlib import AbstractContextManager, asynccontextmanager
from datetime import date, datetime
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import urlparse

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from pydantic import AfterValidator, BaseModel, ConfigDict, model_validator
from sqlalchemy import Connection

from backend import db, logic, seed

# ---------------------------------------------------------------- validation messages

# A field that fails its type check gets its plain message from here.
FIELD_MESSAGES = {
    "name": "Enter a name",
    "email": "Enter an email like name@company.com",
    "website": "Enter a web address like acme.com",
    "value": "Enter a whole number of dollars, 0 or more",
    "probability": "Enter a whole number from 0 to 100",
    "stage": "Choose a stage",
    "status": "Choose a status",
    "kind": "Choose a type",
    "description": "Enter a description",
    "occurred_at": "Enter a date and time",
    "follow_up_date": "Enter a date",
    "close_date": "Enter a date",
    "organization_id": "Choose an organization from the list",
    "contact_id": "Choose a contact from the list",
    "deal_id": "Choose a deal from the list",
    "done": "Choose done or not done",
    "before_id": "Choose a card",
    "after_id": "Choose a card",
}
EMAIL = re.compile(r"^[^@\s]+@[^@\s.]+(\.[^@\s.]+)*\.[A-Za-z]{2,}$")
HOST = re.compile(
    r"^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$"
)


def _required(message: str):
    def check(value):
        if value is None:
            raise ValueError(message)
        return value

    return AfterValidator(check)


def _max_length(limit: int):
    def check(value):
        if value is not None and len(value) > limit:
            raise ValueError(f"Keep it to {limit:,} characters or fewer")
        return value

    return AfterValidator(check)


def _email(value: str | None) -> str | None:
    if value is not None and not EMAIL.match(value):
        raise ValueError(FIELD_MESSAGES["email"])
    return value


def normalize_website(value: str | None) -> str | None:
    """`acme.com` becomes `https://acme.com`. Anything that isn't a web address is refused."""
    if value is None:
        return None
    url = value if re.match(r"^https?://", value, re.IGNORECASE) else f"https://{value}"
    host = (urlparse(url).hostname or "").lower()
    if " " in value or not HOST.match(host):
        raise ValueError(FIELD_MESSAGES["website"])
    return url


def _not_negative(value: int | None) -> int | None:
    if value is not None and value < 0:
        raise ValueError(FIELD_MESSAGES["value"])
    return value


def _percentage(value: int | None) -> int | None:
    if value is not None and not 0 <= value <= 100:
        raise ValueError(FIELD_MESSAGES["probability"])
    return value


Name = Annotated[str | None, _required(FIELD_MESSAGES["name"]), _max_length(200)]
ShortText = Annotated[str | None, _max_length(200)]
LongText = Annotated[str | None, _max_length(5000)]
Stage = Literal["new", "qualified", "proposal", "negotiation", "won", "lost"]


class Body(BaseModel):
    """Blank strings count as missing, and every field's default is checked too."""

    model_config = ConfigDict(
        str_strip_whitespace=True, validate_default=True, extra="ignore"
    )

    @model_validator(mode="before")
    @classmethod
    def _blanks_are_missing(cls, data):
        if isinstance(data, dict):
            return {
                k: (None if isinstance(v, str) and not v.strip() else v)
                for k, v in data.items()
            }
        return data


class OrganizationIn(Body):
    name: Name = None
    website: Annotated[
        str | None, _max_length(300), AfterValidator(normalize_website)
    ] = None
    industry: Annotated[str | None, _max_length(100)] = None
    notes: LongText = None


class ContactIn(Body):
    name: Name = None
    email: Annotated[str | None, _max_length(254), AfterValidator(_email)] = None
    phone: Annotated[str | None, _max_length(50)] = None
    job_title: ShortText = None
    organization_id: int | None = None
    status: Literal["lead", "qualified", "customer"] = "lead"


class DealIn(Body):
    name: Name = None
    organization_id: int | None = None
    contact_id: int | None = None
    stage: Annotated[Stage | None, _required(FIELD_MESSAGES["stage"])] = None
    value: Annotated[
        int | None, _required(FIELD_MESSAGES["value"]), AfterValidator(_not_negative)
    ] = None
    probability: Annotated[int | None, AfterValidator(_percentage)] = None
    close_date: date | None = None


class MoveIn(Body):
    stage: Annotated[Stage | None, _required(FIELD_MESSAGES["stage"])] = None
    before_id: int | None = None
    after_id: int | None = None


class ActivityIn(Body):
    kind: Annotated[
        Literal["note", "call", "email", "stage_change"] | None,
        _required(FIELD_MESSAGES["kind"]),
    ] = None
    description: Annotated[
        str | None, _required(FIELD_MESSAGES["description"]), _max_length(5000)
    ] = None
    occurred_at: Annotated[
        datetime | None, _required(FIELD_MESSAGES["occurred_at"])
    ] = None
    follow_up_date: date | None = None
    done: bool = False
    contact_id: int | None = None
    deal_id: int | None = None

    @model_validator(mode="after")
    def _local_time(self):
        # One user on one computer: "when" is a local time with no time zone.
        if self.occurred_at is not None:
            self.occurred_at = self.occurred_at.replace(tzinfo=None, microsecond=0)
        return self


class DoneIn(Body):
    done: Annotated[bool | None, _required(FIELD_MESSAGES["done"])] = None


# ---------------------------------------------------------------- errors


def _invalid(errors: dict[str, str]) -> JSONResponse:
    return JSONResponse(
        status_code=422, content={"detail": "Some fields need fixing", "errors": errors}
    )


def _validation_error(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)  # registered for this class only
    errors: dict[str, str] = {}
    for error in exc.errors():
        location = [str(part) for part in error["loc"]]
        field = location[1] if len(location) > 1 else location[0]
        if error["type"] == "value_error":
            message = str(error["msg"]).removeprefix("Value error, ")
        else:
            message = FIELD_MESSAGES.get(field, str(error["msg"]))
        errors.setdefault(field, message)
    return _invalid(errors)


def _add_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(
        logic.NotFound,
        lambda _r, _e: JSONResponse(status_code=404, content={"detail": "Not found"}),
    )
    app.add_exception_handler(
        logic.Conflict,
        lambda _r, e: JSONResponse(status_code=409, content={"detail": str(e)}),
    )
    app.add_exception_handler(
        logic.Invalid, lambda _r, e: _invalid({e.field: e.message})
    )


# ---------------------------------------------------------------- the app

ALLOWED_HOSTS = ["localhost", "127.0.0.1"]


Limit = Annotated[int, Query(ge=1, le=500)]
Offset = Annotated[int, Query(ge=0)]
Transaction = Callable[[], AbstractContextManager[Connection]]


def create_app(db_path: Path | None = None) -> FastAPI:
    """Build the app, with its routes and handlers, on the database at `db_path`."""
    engine = db.make_engine(db_path)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if db.create_if_missing(engine):
            seed.seed(engine)  # R-RUN-3: a new database starts with the sample data
        yield
        engine.dispose()

    app = FastAPI(title="Accountable", lifespan=lifespan)
    # Only requests addressed to this computer: a web page that rebinds its own domain to
    # 127.0.0.1 can't read or change the data.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS)
    _add_error_handlers(app)

    def tx() -> AbstractContextManager[Connection]:
        return engine.begin()

    @app.get("/api/meta")
    def meta():
        return logic.meta()

    _add_organization_routes(app, tx)
    _add_contact_routes(app, tx)
    _add_deal_routes(app, tx)
    _add_activity_routes(app, tx)
    _add_summary_routes(app, tx)
    return app


def _add_organization_routes(app: FastAPI, tx: Transaction) -> None:
    """The organization routes."""

    @app.get("/api/organizations")
    def list_organizations():
        with tx() as conn:
            return logic.list_organizations(conn)

    @app.post("/api/organizations", status_code=201)
    def create_organization(body: OrganizationIn):
        with tx() as conn:
            return logic.create_organization(conn, body.model_dump())

    @app.get("/api/organizations/{org_id}")
    def get_organization(org_id: int):
        with tx() as conn:
            return logic.get_organization(conn, org_id)

    @app.put("/api/organizations/{org_id}")
    def update_organization(org_id: int, body: OrganizationIn):
        with tx() as conn:
            return logic.update_organization(conn, org_id, body.model_dump())

    @app.get("/api/organizations/{org_id}/delete-impact")
    def organization_impact(org_id: int):
        with tx() as conn:
            return logic.delete_impact(conn, "organization", org_id)

    @app.delete("/api/organizations/{org_id}")
    def delete_organization(org_id: int):
        with tx() as conn:
            return logic.delete_record(conn, "organization", org_id)


def _add_contact_routes(app: FastAPI, tx: Transaction) -> None:
    """The contact routes."""

    @app.get("/api/contacts")
    def list_contacts():
        with tx() as conn:
            return logic.list_contacts(conn)

    @app.post("/api/contacts", status_code=201)
    def create_contact(body: ContactIn):
        with tx() as conn:
            return logic.create_contact(conn, body.model_dump())

    @app.get("/api/contacts/{contact_id}")
    def get_contact(contact_id: int):
        with tx() as conn:
            return logic.get_contact(conn, contact_id)

    @app.put("/api/contacts/{contact_id}")
    def update_contact(contact_id: int, body: ContactIn):
        with tx() as conn:
            return logic.update_contact(conn, contact_id, body.model_dump())

    @app.get("/api/contacts/{contact_id}/delete-impact")
    def contact_impact(contact_id: int):
        with tx() as conn:
            return logic.delete_impact(conn, "contact", contact_id)

    @app.delete("/api/contacts/{contact_id}")
    def delete_contact(contact_id: int):
        with tx() as conn:
            return logic.delete_record(conn, "contact", contact_id)

    @app.get("/api/contacts/{contact_id}/timeline")
    def contact_timeline(contact_id: int, limit: Limit = 20, offset: Offset = 0):
        with tx() as conn:
            return logic.timeline(conn, "contact", contact_id, limit, offset)


def _add_deal_routes(app: FastAPI, tx: Transaction) -> None:
    """The deal routes, with moving a card on the board."""

    @app.get("/api/deals")
    def list_deals():
        with tx() as conn:
            return logic.list_deals(conn)

    @app.post("/api/deals", status_code=201)
    def create_deal(body: DealIn):
        with tx() as conn:
            return logic.create_deal(conn, body.model_dump())

    @app.get("/api/deals/{deal_id}")
    def get_deal(deal_id: int):
        with tx() as conn:
            return logic.get_deal(conn, deal_id)

    @app.put("/api/deals/{deal_id}")
    def update_deal(deal_id: int, body: DealIn):
        with tx() as conn:
            return logic.update_deal(conn, deal_id, body.model_dump())

    @app.post("/api/deals/{deal_id}/move")
    def move_deal(deal_id: int, body: MoveIn):
        assert body.stage is not None  # required, so validation refused a blank
        with tx() as conn:
            return logic.move_deal(
                conn, deal_id, body.stage, body.before_id, body.after_id
            )

    @app.get("/api/deals/{deal_id}/delete-impact")
    def deal_impact(deal_id: int):
        with tx() as conn:
            return logic.delete_impact(conn, "deal", deal_id)

    @app.delete("/api/deals/{deal_id}")
    def delete_deal(deal_id: int):
        with tx() as conn:
            return logic.delete_record(conn, "deal", deal_id)

    @app.get("/api/deals/{deal_id}/timeline")
    def deal_timeline(deal_id: int, limit: Limit = 20, offset: Offset = 0):
        with tx() as conn:
            return logic.timeline(conn, "deal", deal_id, limit, offset)


def _add_activity_routes(app: FastAPI, tx: Transaction) -> None:
    """The activity routes."""

    @app.post("/api/activities", status_code=201)
    def create_activity(body: ActivityIn):
        with tx() as conn:
            return logic.create_activity(conn, body.model_dump())

    @app.put("/api/activities/{activity_id}")
    def update_activity(activity_id: int, body: ActivityIn):
        with tx() as conn:
            return logic.update_activity(conn, activity_id, body.model_dump())

    @app.patch("/api/activities/{activity_id}/done")
    def set_done(activity_id: int, body: DoneIn):
        assert body.done is not None  # required, so validation refused a blank
        with tx() as conn:
            return logic.set_done(conn, activity_id, body.done)

    @app.delete("/api/activities/{activity_id}")
    def delete_activity(activity_id: int):
        with tx() as conn:
            logic.delete_activity(conn, activity_id)
            return {"deleted": activity_id}


def _add_summary_routes(app: FastAPI, tx: Transaction) -> None:
    """The pipeline and the dashboard."""

    @app.get("/api/pipeline")
    def pipeline():
        with tx() as conn:
            return logic.pipeline(conn)

    @app.get("/api/dashboard")
    def dashboard():
        with tx() as conn:
            return logic.dashboard(conn)


app = create_app()
