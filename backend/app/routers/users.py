"""Users API router."""

from typing import List
from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_user, get_db, get_user_service, require_admin
from app.core.exceptions import ValidationException
from app.schemas.common import MessageResponse
from app.schemas.user import (
    AvatarConfirmRequest,
    AvatarUploadUrlRequest,
    AvatarUploadUrlResponse,
    ProvisionUserResponse,
    UserCreate,
    UserResponse,
    UserTokenPayload,
)
from app.services.s3_service import s3_service
from app.services.user_service import UserService

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("", response_model=List[UserResponse])
async def list_users(
    session: AsyncSession = Depends(get_db),
    current_user: UserTokenPayload = Depends(get_current_user),
    user_service: UserService = Depends(get_user_service),
) -> List[UserResponse]:
    """Retrieve all registered users."""
    users = await user_service.get_users(session)
    return [UserResponse.model_validate(u) for u in users]


@router.get("/me", response_model=UserResponse)
async def get_my_profile(
    session: AsyncSession = Depends(get_db),
    current_user: UserTokenPayload = Depends(get_current_user),
    user_service: UserService = Depends(get_user_service),
) -> UserResponse:
    """Retrieve profile of the currently authenticated user."""
    user = await user_service.get_user(session, current_user.id)
    return UserResponse.model_validate(user)


@router.post("/me/avatar/upload-url", response_model=AvatarUploadUrlResponse)
async def get_avatar_upload_url(
    data: AvatarUploadUrlRequest,
    current_user: UserTokenPayload = Depends(get_current_user),
) -> AvatarUploadUrlResponse:
    """Generates a pre-signed S3 PUT URL for direct browser avatar upload (max 2MB, 5 min expiry)."""
    result = s3_service.generate_avatar_upload_url(
        user_id=current_user.id,
        file_type=data.file_type,
        file_size=data.file_size,
    )
    return AvatarUploadUrlResponse(**result)


@router.patch("/me/avatar/confirm", response_model=UserResponse)
async def confirm_avatar_upload(
    data: AvatarConfirmRequest,
    session: AsyncSession = Depends(get_db),
    current_user: UserTokenPayload = Depends(get_current_user),
    user_service: UserService = Depends(get_user_service),
) -> UserResponse:
    """Persists verified avatar URL for current user after direct S3 upload."""
    if not s3_service.validate_avatar_ownership(current_user.id, data.avatar_url):
        raise ValidationException("Avatar key does not belong to the authenticated user account.")

    updated_user = await user_service.update_avatar(
        session=session,
        user_id=current_user.id,
        avatar_url=data.avatar_url,
    )
    return UserResponse.model_validate(updated_user)


@router.post("/create", response_model=ProvisionUserResponse, status_code=status.HTTP_201_CREATED)
async def provision_user(
    data: UserCreate,
    session: AsyncSession = Depends(get_db),
    current_user: UserTokenPayload = Depends(require_admin),
    user_service: UserService = Depends(get_user_service),
) -> ProvisionUserResponse:
    """Provision a new team member and generate an invitation link (Admin only)."""
    return await user_service.provision_user(session, data, current_user)


@router.get("/{id}", response_model=UserResponse)
async def get_user(
    id: str,
    session: AsyncSession = Depends(get_db),
    current_user: UserTokenPayload = Depends(get_current_user),
    user_service: UserService = Depends(get_user_service),
) -> UserResponse:
    """Retrieve user profile by ID."""
    user = await user_service.get_user(session, id)
    return UserResponse.model_validate(user)


@router.delete("/{id}", response_model=MessageResponse)
async def delete_user(
    id: str,
    session: AsyncSession = Depends(get_db),
    current_user: UserTokenPayload = Depends(require_admin),
    user_service: UserService = Depends(get_user_service),
) -> MessageResponse:
    """Delete a user, unassign their tasks to TODO, and revoke memberships (Admin only)."""
    await user_service.delete_user(session, id, current_user)
    return MessageResponse(message="Team member deleted successfully")
