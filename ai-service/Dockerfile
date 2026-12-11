# CraftNull AI service (Sector 3) — Python 3.11 + FastAPI + Uvicorn (1 worker) พอร์ต 8000
# สร้างได้ทั้ง ARM64 (Raspberry Pi 5) และ AMD64 (Cloud Run / RunPod / Modal):
#   docker buildx build --platform linux/arm64,linux/amd64 -t <registry>/craftnull-ai:latest ai-service
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PORT=8000

WORKDIR /srv
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY app ./app
# เครื่องตรวจ QC ในเครื่อง — ใช้ได้เมื่อลง requirements-qc.txt เพิ่ม (image บน Pi ไม่ลง → /ai/qc/inspect ตอบ 503)
COPY routers ./routers
COPY qc_engine ./qc_engine

# ไม่รันด้วย root
RUN useradd --system --uid 10001 --no-create-home craftnull
USER craftnull

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request,os; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"8000\")}/health', timeout=4)"

# PORT เปลี่ยนได้จาก env (Cloud Run ส่ง PORT มาให้เอง)
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --workers 1 --proxy-headers --no-server-header"]
