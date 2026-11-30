# syntax=docker/dockerfile:1.7
# Build context: the repository root (the service depends on packages/taskstats).
FROM python:3.13-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY services/analytics/requirements.txt ./requirements.txt
RUN pip install -r requirements.txt
COPY packages/taskstats /tmp/taskstats
RUN pip install /tmp/taskstats && rm -rf /tmp/taskstats
COPY services/analytics/app ./app
RUN useradd --system --uid 10001 analytics
USER analytics
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\", \"8000\")}/health', timeout=2)" || exit 1
# Listens on $PORT when the host sets one (Render does), otherwise 8000.
# exec keeps uvicorn as PID 1 so SIGTERM reaches it; --timeout-graceful-shutdown lets requests finish.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --timeout-graceful-shutdown 20"]
