#!/bin/sh
set -eu

URI="${MONGODB_URI:-mongodb://mongo:27017}"
DB="${MONGODB_DB:-micro_grad_app19}"
SEED="/seed/${DB}"
FORCE="${MONGO_FORCE_RESTORE:-0}"

echo "[mongo-init] target db=${DB} uri=${URI}"

if [ ! -d "$SEED" ] || [ -z "$(ls -A "$SEED" 2>/dev/null)" ]; then
  echo "[mongo-init] no seed at ${SEED} - skip restore (run scripts/docker-dump-db.ps1 on the source machine first)"
  exit 0
fi

echo "[mongo-init] waiting for MongoDB..."
until mongosh "$URI" --quiet --eval "db.adminCommand('ping')" >/dev/null 2>&1; do
  sleep 1
done

COUNT="$(mongosh "$URI/${DB}" --quiet --eval "db.students.countDocuments()" 2>/dev/null || echo 0)"
COUNT="${COUNT:-0}"

if [ "$FORCE" != "1" ] && [ "$COUNT" != "0" ]; then
  echo "[mongo-init] ${DB} already has ${COUNT} students - skip restore (set MONGO_FORCE_RESTORE=1 to overwrite)"
  exit 0
fi

echo "[mongo-init] restoring ${SEED} -> ${DB} (--drop)..."
mongorestore --uri="$URI" --drop --db="$DB" "$SEED"
echo "[mongo-init] restore finished."
