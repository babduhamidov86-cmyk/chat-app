# syntax=docker/dockerfile:1
# Global Messenger — backend + tayyor statik frontend (static/index.html)
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOST=0.0.0.0 \
    PORT=8000 \
    CHAT_APP_DATA_DIR=/data

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY server.py ./
COPY backend ./backend
COPY static ./static

RUN useradd --create-home --uid 10001 app \
    && mkdir -p /data/uploads/avatars \
    && chown -R app:app /app /data

USER app
VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3)"

CMD ["python3", "server.py"]
