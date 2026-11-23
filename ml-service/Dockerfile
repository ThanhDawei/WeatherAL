FROM python:3.11-slim
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
RUN python data/generate_datasets.py && python eda/run_eda.py && python preprocessing/run_preprocessing.py && python experiments/run_all_experiments.py

EXPOSE 8000
CMD ["sh", "-c", "if [ ! -f data/weather_stations_noaa.csv ] || [ ! -d data/cv_samples/tile_01_hue_urban_overflow ]; then python data/generate_datasets.py; fi && uvicorn api.main:app --host 0.0.0.0 --port 8000"]
