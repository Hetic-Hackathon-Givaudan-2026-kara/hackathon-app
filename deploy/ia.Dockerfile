# Service IA (FastAPI). Au démarrage : indexation du corpus, préchauffage du modèle, puis l'API.
FROM python:3.13-slim
WORKDIR /app
COPY ia/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY ia/ ./
EXPOSE 8000
CMD ["sh", "-c", "python ingest.py && python -c 'import rag; rag.chat([{\"role\": \"user\", \"content\": \"Bonjour\"}])' && exec uvicorn main:app --host 0.0.0.0 --port 8000"]
