FROM python:3.10-slim

ENV PYTHONUNBUFFERED=1
ENV PYTHONDONTWRITEBYTECODE=1
# Force PyTorch en mode CPU — aucun composant CUDA requis
ENV CUDA_VISIBLE_DEVICES=""
ENV TORCH_CUDA_ARCH_LIST=""

WORKDIR /app

RUN apt-get update && apt-get install -y \
    gcc g++ \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
COPY wheels/ ./wheels/

# Installation propre de PyTorch CPU (Règle l'erreur libcublas)
RUN pip install --no-cache-dir torch==2.0.1+cpu --extra-index-url https://download.pytorch.org/whl/cpu

# Dépendances FastAPI (psycopg2-binary SUPPRIMÉ)
RUN pip install --no-cache-dir --no-index --find-links=./wheels \
    fastapi==0.104.0 \
    uvicorn==0.23.2 \
    pydantic==2.4.0 \
    "numpy>=1.24.3" \
    python-multipart==0.0.6

COPY api.py .
COPY bilstm_model.pth .
COPY bilstm_config.pkl .

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health', timeout=5)" || exit 1

CMD ["uvicorn", "api:app", "--host", "0.0.0.0", "--port", "8000"]