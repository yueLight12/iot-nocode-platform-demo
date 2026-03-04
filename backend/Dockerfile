FROM python:3.10-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app

# if a frontend build has been generated above the backend folder, copy it
# using a shell step so the build won't fail when the directory is missing
RUN if [ -d ../frontend/build ]; then \
        cp -R ../frontend/build ./app/frontend_build; \
    fi

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
