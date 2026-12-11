"""Chat presence over the real socket stack: "typing" reaches the other person
only; "online" lists the others with a socket open, and drops them when it
closes; outsiders can do neither. Real PostgreSQL, in-memory channel layer."""

from uuid import UUID

import pytest
from channels.db import database_sync_to_async
from django.db import connections

from nextnode.application.conversations.live import PRESENCE_TTL_SECONDS
from nextnode.domain.conversations import Subject, SubjectKind
from nextnode.infrastructure.container import get_container, override_container
from nextnode.infrastructure.realtime.presence import InMemoryPresenceStore
from tests.conversation_fakes import make_account
from tests.test_conversations_socket import connect, next_of

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture(autouse=True)
def container(verifier):
    with override_container(token_verifier=verifier, presence_store=InMemoryPresenceStore()):
        yield


@pytest.fixture(autouse=True)
async def close_socket_thread_connections():
    yield
    await database_sync_to_async(connections.close_all)()


@pytest.fixture
def people(db) -> dict[str, int]:
    return {
        sub: make_account(sub, name, role)
        for sub, role, name in (
            ("user_client", "client", "Grace"),
            ("user_dev", "developer", "Ada"),
            ("user_other", "developer", "Linus"),
        )
    }


@pytest.fixture
def conversation_id(people) -> UUID:
    view = get_container().open_conversation.execute(
        Subject(SubjectKind.LEAD_APPLICATION, "a-1"), [people["user_client"], people["user_dev"]]
    )
    return UUID(view.id)


async def test_typing_reaches_the_other_person_and_not_the_typist(make_token, conversation_id, people):
    client = await connect(make_token, "user_client")
    dev = await connect(make_token, "user_dev")
    await dev.send_json_to({"type": "conversation.typing", "conversation_id": str(conversation_id)})
    frame = await next_of(client, "conversation.typing")
    assert frame == {
        "type": "conversation.typing",
        "conversation_id": str(conversation_id),
        "account_id": people["user_dev"],
    }
    assert await dev.receive_nothing(timeout=0.3)
    await client.disconnect()
    await dev.disconnect()


async def test_online_lists_the_others_with_a_socket_open(make_token, conversation_id, people):
    dev = await connect(make_token, "user_dev")
    query = {"type": "presence.query", "conversation_id": str(conversation_id)}
    await dev.send_json_to(query)
    assert (await next_of(dev, "presence"))["online"] == []

    client = await connect(make_token, "user_client")
    await dev.send_json_to(query)
    assert (await next_of(dev, "presence"))["online"] == [people["user_client"]]

    await client.disconnect()
    await dev.send_json_to(query)
    assert (await next_of(dev, "presence"))["online"] == []
    await dev.disconnect()


@pytest.mark.parametrize("frame_type", ["conversation.typing", "presence.query"])
async def test_an_outsider_is_disconnected(make_token, conversation_id, frame_type):
    other = await connect(make_token, "user_other")
    await other.send_json_to({"type": frame_type, "conversation_id": str(conversation_id)})
    assert await other.receive_output(timeout=3) == {"type": "websocket.close", "code": 4403}


def test_a_socket_that_stops_renewing_drops_out():
    clock = [0.0]
    store = InMemoryPresenceStore(now=lambda: clock[0])
    store.mark_online(7, "socket-a", PRESENCE_TTL_SECONDS)
    store.mark_online(7, "socket-b", PRESENCE_TTL_SECONDS)
    store.mark_offline(7, "socket-a")
    assert store.online([7, 8]) == {7}
    clock[0] = PRESENCE_TTL_SECONDS + 1
    assert store.online([7]) == set()
