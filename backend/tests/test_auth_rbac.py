""" Integration tests Tests for Role-Based Access Control (RBAC) and object-level authorization."""

from datetime import date, timedelta
from httpx import AsyncClient
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, hash_password
from app.daos.column_dao import column_dao
from app.daos.project_dao import project_dao
from app.daos.task_dao import task_dao
from app.daos.user_dao import user_dao
from app.models.column import BoardColumn
from app.models.project import Project, ProjectStatus
from app.models.task import Task, TaskPriority
from app.models.user import User, UserRole


@pytest.mark.asyncio
async def test_rbac_admin_vs_member_project_actions(async_client: AsyncClient, db_session: AsyncSession):
    """Verify Admin can create and delete projects while Member is rejected with 403 Forbidden."""
    # Seed Admin and Member
    admin = User(
        id="usr_rbac_admin",
        name="Admin Boss",
        email="admin.boss@taskflow.dev",
        role=UserRole.ADMIN,
        password_hash=hash_password("Pass123!"),
    )
    member = User(
        id="usr_rbac_member",
        name="Member Staff",
        email="member.staff@taskflow.dev",
        role=UserRole.MEMBER,
        password_hash=hash_password("Pass123!"),
    )
    await user_dao.create(db_session, admin)
    await user_dao.create(db_session, member)

    admin_token = create_access_token({"sub": admin.id, "role": "ADMIN"})
    member_token = create_access_token({"sub": member.id, "role": "MEMBER"})

    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    member_headers = {"Authorization": f"Bearer {member_token}"}

    # 1. Member CANNOT create project (403 Forbidden)
    res_mem_create = await async_client.post(
        "/task_management/api/v1/projects",
        json={"name": "Member Project", "key": "MEM", "description": "Forbidden"},
        headers=member_headers,
    )
    assert res_mem_create.status_code == 403
    assert "administrator" in res_mem_create.json()["message"].lower()

    # 2. Admin CAN create project (201 Created)
    res_adm_create = await async_client.post(
        "/task_management/api/v1/projects",
        json={"name": "Admin Project", "key": "ADM", "description": "Allowed"},
        headers=admin_headers,
    )
    assert res_adm_create.status_code == 201
    proj_id = res_adm_create.json()["id"]

    # 3. Member CANNOT delete project (403 Forbidden)
    res_mem_del = await async_client.delete(f"/task_management/api/v1/projects/{proj_id}", headers=member_headers)
    assert res_mem_del.status_code == 403

    # 4. Admin CAN delete project (200 OK)
    res_adm_del = await async_client.delete(f"/task_management/api/v1/projects/{proj_id}", headers=admin_headers)
    assert res_adm_del.status_code == 200


@pytest.mark.asyncio
async def test_rbac_admin_vs_member_column_actions(async_client: AsyncClient, db_session: AsyncSession):
    """Verify Column configuration (creation, reorder, delete) is restricted to Admins (403 for Members)."""
    admin = User(id="u_col_admin", name="Admin Col", email="admin.col@taskflow.dev", role=UserRole.ADMIN)
    member = User(id="u_col_member", name="Member Col", email="member.col@taskflow.dev", role=UserRole.MEMBER)
    await user_dao.create(db_session, admin)
    await user_dao.create(db_session, member)

    admin_token = create_access_token({"sub": admin.id, "role": "ADMIN"})
    member_token = create_access_token({"sub": member.id, "role": "MEMBER"})

    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    member_headers = {"Authorization": f"Bearer {member_token}"}

    # 1. Member cannot create column (403)
    res_create = await async_client.post(
        "/task_management/api/v1/columns",
        json={"title": "QA Column"},
        headers=member_headers,
    )
    assert res_create.status_code == 403

    # 2. Member cannot reorder columns (403)
    res_reorder = await async_client.post(
        "/task_management/api/v1/columns/reorder",
        json={"columnIds": ["TODO", "DONE"]},
        headers=member_headers,
    )
    assert res_reorder.status_code == 403

    # 3. Member cannot delete columns (403)
    res_del = await async_client.delete("/task_management/api/v1/columns/TODO", headers=member_headers)
    assert res_del.status_code == 403

    # 4. Admin CAN create column (201 Created)
    res_adm_create = await async_client.post(
        "/task_management/api/v1/columns",
        json={"title": "QA Column"},
        headers=admin_headers,
    )
    assert res_adm_create.status_code == 201


@pytest.mark.asyncio
async def test_object_level_task_permissions(async_client: AsyncClient, db_session: AsyncSession):
    """Verify object-level task access control: members can only modify assigned or created tasks."""
    admin = User(id="u_tsk_admin", name="Admin Task", email="admin.task@taskflow.dev", role=UserRole.ADMIN)
    member1 = User(id="u_tsk_mem1", name="Member One", email="mem1@taskflow.dev", role=UserRole.MEMBER)
    member2 = User(id="u_tsk_mem2", name="Member Two", email="mem2@taskflow.dev", role=UserRole.MEMBER)
    await user_dao.create(db_session, admin)
    await user_dao.create(db_session, member1)
    await user_dao.create(db_session, member2)

    c_todo = BoardColumn(id="TODO", title="To Do", order=0)
    c_prog = BoardColumn(id="IN_PROGRESS", title="In Progress", order=1)
    await column_dao.create(db_session, c_todo)
    await column_dao.create(db_session, c_prog)

    proj = Project(
        id="prj_obj_rbac",
        name="Object RBAC",
        key="OBJ",
        description="Object level testing",
        status=ProjectStatus.ACTIVE,
        owner_id=admin.id,
        members=[admin, member1, member2],
    )
    await project_dao.create(db_session, proj)

    # Task assigned to member1
    task1 = Task(
        id="OBJ-000001",
        title="Member 1 Task",
        description="Assigned to member1",
        status="TODO",
        priority=TaskPriority.MEDIUM,
        due_date=date.today() + timedelta(days=5),
        project_id=proj.id,
        assignee_id=member1.id,
        created_by_id=admin.id,
    )
    await task_dao.create(db_session, task1)

    m1_token = create_access_token({"sub": member1.id, "role": "MEMBER"})
    m2_token = create_access_token({"sub": member2.id, "role": "MEMBER"})
    admin_token = create_access_token({"sub": admin.id, "role": "ADMIN"})

    m1_headers = {"Authorization": f"Bearer {m1_token}"}
    m2_headers = {"Authorization": f"Bearer {m2_token}"}
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # 1. Member 2 tries to edit task assigned to Member 1 -> 403 Forbidden
    res_m2_edit = await async_client.put(
        f"/task_management/api/v1/tasks/{task1.id}",
        json={"title": "Unauthorized Modification"},
        headers=m2_headers,
    )
    assert res_m2_edit.status_code == 403
    assert "assigned to you" in res_m2_edit.json()["message"].lower()

    # 2. Member 1 (the assignee) CAN edit the task -> 200 OK
    res_m1_edit = await async_client.put(
        f"/task_management/api/v1/tasks/{task1.id}",
        json={"status": "IN_PROGRESS"},
        headers=m1_headers,
    )
    assert res_m1_edit.status_code == 200
    assert res_m1_edit.json()["status"] == "IN_PROGRESS"

    # 3. Member cannot delete task -> 403 Forbidden
    res_m1_del = await async_client.delete(f"/task_management/api/v1/tasks/{task1.id}", headers=m1_headers)
    assert res_m1_del.status_code == 403

    # 4. Admin CAN delete task -> 200 OK
    res_adm_del = await async_client.delete(f"/task_management/api/v1/tasks/{task1.id}", headers=admin_headers)
    assert res_adm_del.status_code == 200


@pytest.mark.asyncio
async def test_assigned_non_member_and_admin_can_move_task(async_client: AsyncClient, db_session: AsyncSession):
    """Verify assigned user can move their task even if not a project member, and Admin has no restrictions."""
    admin = User(id="usr_adm_move", name="Admin", email="adm_move@tf.com", role=UserRole.ADMIN)
    assigned_user = User(id="usr_mem_assigned", name="Assigned", email="assigned@tf.com", role=UserRole.MEMBER)
    outsider = User(id="usr_mem_outsider", name="Outsider", email="outsider@tf.com", role=UserRole.MEMBER)
    for u in [admin, assigned_user, outsider]:
        await user_dao.create(db_session, u)

    for col_id, title, order in [("TODO", "To Do", 0), ("IN_PROGRESS", "In Progress", 1), ("IN_REVIEW", "In Review", 2)]:
        await column_dao.create(db_session, BoardColumn(id=col_id, title=title, order=order))

    # Project has only admin as member (assigned_user and outsider are NOT members)
    proj = Project(
        id="prj_restricted_move",
        name="Restricted Move Project",
        key="RMP",
        description="Restricted project",
        status=ProjectStatus.ACTIVE,
        owner_id=admin.id,
        members=[admin],
    )
    await project_dao.create(db_session, proj)

    task = Task(
        id="RMP-000001",
        title="Task For Non-Member Assignee",
        description="Created by admin",
        status="TODO",
        priority=TaskPriority.LOW,
        due_date=date.today() + timedelta(days=5),
        project_id=proj.id,
        assignee_id=assigned_user.id,
        created_by_id=admin.id,
    )
    await task_dao.create(db_session, task)

    assigned_headers = {"Authorization": f"Bearer {create_access_token({'sub': assigned_user.id, 'role': 'MEMBER'})}"}
    outsider_headers = {"Authorization": f"Bearer {create_access_token({'sub': outsider.id, 'role': 'MEMBER'})}"}
    admin_headers = {"Authorization": f"Bearer {create_access_token({'sub': admin.id, 'role': 'ADMIN'})}"}

    # 1. Outsider (not a member, not assigned) -> 403 Forbidden
    res_outsider = await async_client.put(
        f"/task_management/api/v1/tasks/{task.id}",
        json={"status": "IN_PROGRESS"},
        headers=outsider_headers,
    )
    assert res_outsider.status_code == 403
    assert "do not have access to this project" in res_outsider.json()["message"]

    # 2. Assigned user (even though not in project.members) CAN move the task -> 200 OK
    res_assigned = await async_client.put(
        f"/task_management/api/v1/tasks/{task.id}",
        json={"status": "IN_PROGRESS"},
        headers=assigned_headers,
    )
    assert res_assigned.status_code == 200
    assert res_assigned.json()["status"] == "IN_PROGRESS"

    # 3. Admin CAN move any task without restriction -> 200 OK
    res_admin = await async_client.put(
        f"/task_management/api/v1/tasks/{task.id}",
        json={"status": "IN_REVIEW"},
        headers=admin_headers,
    )
    assert res_admin.status_code == 200
    assert res_admin.json()["status"] == "IN_REVIEW"


@pytest.mark.asyncio
async def test_member_cannot_delete_own_created_task(async_client: AsyncClient, db_session: AsyncSession):
    """Verify even a task creator with MEMBER role is forbidden from deleting tasks; only ADMIN can delete."""
    admin = User(id="usr_adm_del", name="Admin Del", email="adm_del@tf.com", role=UserRole.ADMIN)
    member = User(id="usr_mem_del", name="Member Creator", email="mem_del@tf.com", role=UserRole.MEMBER)
    await user_dao.create(db_session, admin)
    await user_dao.create(db_session, member)

    proj = Project(
        id="prj_del_rbac",
        name="Delete RBAC Project",
        key="DRB",
        description="Task deletion RBAC check",
        status=ProjectStatus.ACTIVE,
        owner_id=admin.id,
        members=[admin, member],
    )
    await project_dao.create(db_session, proj)

    task = Task(
        id="tsk_mem_created",
        title="Member Created Task",
        project_id=proj.id,
        status="TODO",
        priority=TaskPriority.MEDIUM,
        due_date=date.today() + timedelta(days=5),
        assignee_id=member.id,
        created_by_id=member.id,
    )
    await task_dao.create(db_session, task)

    member_headers = {"Authorization": f"Bearer {create_access_token({'sub': member.id, 'role': 'MEMBER'})}"}
    admin_headers = {"Authorization": f"Bearer {create_access_token({'sub': admin.id, 'role': 'ADMIN'})}"}

    res_member_del = await async_client.delete(
        f"/task_management/api/v1/tasks/{task.id}",
        headers=member_headers,
    )
    assert res_member_del.status_code == 403

    res_admin_del = await async_client.delete(
        f"/task_management/api/v1/tasks/{task.id}",
        headers=admin_headers,
    )
    assert res_admin_del.status_code == 200
