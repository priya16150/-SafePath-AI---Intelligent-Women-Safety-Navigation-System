from fastapi import FastAPI, Request, HTTPException
from fastapi.templating import Jinja2Templates
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse, HTMLResponse
from pydantic import BaseModel
import random
import math
from datetime import datetime
import os

app = FastAPI(title="SafePath AI", description="Women Safety Navigation System")

# Create directories if they don't exist
os.makedirs("static/css", exist_ok=True)
os.makedirs("static/js", exist_ok=True)
os.makedirs("templates", exist_ok=True)

# Mount static files
app.mount("/static", StaticFiles(directory="static"), name="static")

# Initialize templates
templates = Jinja2Templates(directory="templates")

# ------------------- MOCK DATASETS -------------------
CRIME_HOTSPOTS = [
    (12.9716, 77.5946, 0.9), (12.9352, 77.6245, 0.8),
    (12.9882, 77.5885, 0.7), (12.9783, 77.6125, 0.6),
    (12.9569, 77.6182, 0.4), (12.9412, 77.5922, 0.3),
]

def get_crowd_density(lat: float, lng: float, hour: int) -> float:
    base = random.uniform(0.3, 0.8)
    if 8 <= hour <= 10 or 17 <= hour <= 19:
        base += 0.3
    elif 22 <= hour or hour <= 5:
        base -= 0.2
    return round(min(1.0, max(0.1, base)), 2)

def get_lighting_score(lat: float, lng: float, hour: int) -> float:
    if 6 <= hour <= 18:
        return round(random.uniform(0.7, 1.0), 2)
    return round(random.uniform(0.2, 0.6), 2)

def calculate_safety_score(lat: float, lng: float, hour: int) -> float:
    min_dist = min(math.hypot(lat - hlat, lng - hlng) for hlat, hlng, _ in CRIME_HOTSPOTS)
    crime_risk = 1.0 - (min_dist / 0.05) if min_dist < 0.05 else 0.1
    crime_risk = max(0.0, min(1.0, crime_risk))
    lighting = get_lighting_score(lat, lng, hour)
    crowd = get_crowd_density(lat, lng, hour)
    hour_penalty = 1.0 if hour < 21 and hour > 6 else 0.6
    raw_score = ((1 - crime_risk) * 0.5 + lighting * 0.3 + crowd * 0.2) * hour_penalty
    return round(raw_score * 100, 1)

# ------------------- HTML ROUTE -------------------
@app.get("/", response_class=HTMLResponse)
async def index():
    # Read the HTML file directly
    html_path = os.path.join("templates", "index.html")
    if os.path.exists(html_path):
        with open(html_path, "r", encoding="utf-8") as f:
            html_content = f.read()
        return HTMLResponse(content=html_content)
    else:
        return HTMLResponse(content="<h1>Error: index.html not found in templates folder</h1>", status_code=404)

# ------------------- API ENDPOINTS -------------------
class LocationData(BaseModel):
    lat: float
    lng: float

@app.post("/api/safety_score")
async def safety_score(loc: LocationData):
    hour = datetime.now().hour
    score = calculate_safety_score(loc.lat, loc.lng, hour)
    return {
        "safety_score": score,
        "crowd_density": get_crowd_density(loc.lat, loc.lng, hour),
        "lighting_score": get_lighting_score(loc.lat, loc.lng, hour),
        "crime_nearby": score < 40,
        "time_of_day": "Day" if 6 <= hour <= 18 else "Night"
    }

class RouteRequest(BaseModel):
    start: LocationData
    end: LocationData

@app.post("/api/route_safety")
async def route_safety(route: RouteRequest):
    lat1, lng1 = route.start.lat, route.start.lng
    lat2, lng2 = route.end.lat, route.end.lng
    segments = []
    for i in range(6):
        t = i / 5
        lat = lat1 + (lat2 - lat1) * t
        lng = lng1 + (lng2 - lng1) * t
        score = calculate_safety_score(lat, lng, datetime.now().hour)
        segments.append({"lat": lat, "lng": lng, "score": score})
    overall = sum(s["score"] for s in segments) / len(segments)
    return {"segments": segments, "overall_safety": round(overall, 1)}

@app.get("/api/heatmap_data")
async def heatmap_data():
    features = []
    for lat, lng, weight in CRIME_HOTSPOTS:
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lng, lat]},
            "properties": {"intensity": weight}
        })
    return {
        "type": "FeatureCollection",
        "features": features
    }

class SOSData(BaseModel):
    lat: float
    lng: float
    reason: str = "User triggered SOS"

@app.post("/api/sos")
async def sos_alert(data: SOSData):
    print(f"🚨 SOS ALERT! Location: {data.lat},{data.lng} - Reason: {data.reason}")
    print(f"📱 Emergency contacts notified (simulated)")
    return {"status": "success", "message": "Emergency contacts notified"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=5000)