"""Backend Pre-Deployment Environment Validation Gate.

Validates all required backend environment variables using the published
`shared-pre-deployment` package.
"""

from __future__ import annotations

import sys
from shared_pre_deployment import EnvCheck, PreDeploymentRunner

# Required environment variables to validate
REQUIRED_ENVIRONMENT_VARIABLES = [
    "JWT_SECRET",
    "POSTGRES_PASSWORD",
    "DATABASE_URL",
    "BREVO_API_KEY",
]


def validate_environment() -> int:
    """Validate required environment variables using shared-pre-deployment."""
    runner = PreDeploymentRunner(
        title="Backend Pre-Deployment Environment Safety Gate",
        fail_fast=True,
    )
    runner.register_env_check(
        required_vars=REQUIRED_ENVIRONMENT_VARIABLES,
        name="Environment Variables Validation",
    )
    return runner.run_sync()


if __name__ == "__main__":
    exit_code = validate_environment()
    sys.exit(exit_code)
