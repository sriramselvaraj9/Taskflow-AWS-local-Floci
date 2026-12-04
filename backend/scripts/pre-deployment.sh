#!/bin/sh
set -e

echo "=================================================="
echo " TaskFlow Pre-Deployment Verification Gate"
echo "=================================================="

# ------------------------------------------------------------------------------
# STEP 1: Environment Variable Validation
# ------------------------------------------------------------------------------
echo ""
echo "[INFO] Step 1: Validating environment variables..."
python scripts/pre_deployment.py

# ------------------------------------------------------------------------------
# STEP 2: Redis Connectivity
# ------------------------------------------------------------------------------
echo ""
echo "[INFO] Step 2: Checking Redis connectivity..."
if command -v shared-pre-deployment >/dev/null 2>&1; then
    shared-pre-deployment --check-redis
else
    python -m shared_pre_deployment.cli --check-redis
fi

# ------------------------------------------------------------------------------
# STEP 3: PostgreSQL Connectivity
# ------------------------------------------------------------------------------
echo ""
echo "[INFO] Step 3: Checking PostgreSQL connectivity..."
if command -v shared-pre-deployment >/dev/null 2>&1; then
    shared-pre-deployment --check-postgres
else
    python -m shared_pre_deployment.cli --check-postgres
fi

# ------------------------------------------------------------------------------
# STEP 4: Database Migrations
# ------------------------------------------------------------------------------
echo ""
echo "[INFO] Step 4: Running database migrations (alembic upgrade head)..."
alembic upgrade head
echo "[SUCCESS] Database migrations applied successfully."

# ------------------------------------------------------------------------------
# STEP 5: Complete Test Suite
# ------------------------------------------------------------------------------
echo ""
echo "[INFO] Step 5: Running automated test suite (pytest)..."
python -m pytest --no-cov
echo "[SUCCESS] All automated tests passed successfully."

# ------------------------------------------------------------------------------
# FINAL RESULT
# ------------------------------------------------------------------------------
echo ""
echo "=================================================="
echo " [SUCCESS] All pre-deployment checks passed!"
echo "=================================================="
exit 0
