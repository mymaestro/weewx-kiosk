import sqlite3
import math
import random
from datetime import datetime, timezone

# --- CONFIGURATION ---
DB_PATH = "/var/lib/weewx/weewx.sdb"
START_DATE = "2025-01-01 00:00:00"
INTERVAL_SEC = 300  # 5 minutes (standard WeeWX archive interval)
US_UNITS = 1        # 1 = US Customary (°F, inHg, mph, inches)

def generate_backfill():
    start_ts = int(datetime.strptime(START_DATE, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc).timestamp())
    now_ts = int(datetime.now(timezone.utc).timestamp())
    end_ts = now_ts - (now_ts % INTERVAL_SEC)

    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    # Check which columns actually exist in your archive table (handles wview vs wview_extended)
    cur.execute("PRAGMA table_info(archive)")
    existing_cols = {row[1] for row in cur.fetchall()}
    if not existing_cols:
        raise RuntimeError("No 'archive' table found. Start WeeWX once to initialize the schema.")

    # Candidate fields to populate
    target_cols = [
        "dateTime", "usUnits", "interval",
        "outTemp", "inTemp", "outHumidity", "inHumidity",
        "barometer", "pressure", "altimeter",
        "windSpeed", "windDir", "windGust", "windGustDir",
        "rain", "rainRate", "dewpoint", "windchill", "heatindex", "UV", "radiation"
    ]
    cols = [c for c in target_cols if c in existing_cols]
    placeholders = ", ".join(["?"] * len(cols))
    sql = f"INSERT OR IGNORE INTO archive ({', '.join(cols)}) VALUES ({placeholders})"

    rows = []
    for ts in range(start_ts, end_ts, INTERVAL_SEC):
        # Time fractions for realistic cycles
        day_frac = (ts % 86400) / 86400.0
        year_frac = ((ts / 86400.0) % 365.25) / 365.25

        # Seasonal + diurnal temperature (°F)
        seasonal_temp = 68.0 - 22.0 * math.cos(2 * math.pi * (year_frac - 0.05))
        diurnal_temp = -10.0 * math.cos(2 * math.pi * (day_frac - 0.15))
        out_temp = round(seasonal_temp + diurnal_temp + random.uniform(-0.8, 0.8), 2)
        in_temp = round(70.0 + 2.0 * math.sin(2 * math.pi * day_frac) + random.uniform(-0.3, 0.3), 2)

        # Humidity inversely correlated with temp (%)
        out_hum = round(min(98.0, max(25.0, 65.0 - (diurnal_temp * 1.8) + random.uniform(-2, 2))), 1)
        in_hum = round(45.0 + random.uniform(-2, 2), 1)

        # Pressure (inHg)
        baro = round(30.05 + 0.25 * math.sin(2 * math.pi * (ts / (86400 * 4.5))) + random.uniform(-0.01, 0.01), 3)

        # Wind (mph & degrees)
        wind_speed = round(max(0.0, 6.0 + 4.0 * math.sin(2 * math.pi * day_frac) + random.gauss(0, 2.5)), 1)
        wind_gust = round(wind_speed + random.uniform(1.0, 6.0), 1) if wind_speed > 0 else 0.0
        wind_dir = round((180.0 + 45.0 * math.sin(2 * math.pi * year_frac) + random.uniform(-25, 25)) % 360, 0)

        # Occasional rain bursts
        is_raining = random.random() < 0.015
        rain = round(random.choice([0.01, 0.02, 0.04]), 2) if is_raining else 0.0
        rain_rate = round(rain * (3600 / INTERVAL_SEC), 2)

        # Derived approximations
        dewpoint = round(out_temp - ((100.0 - out_hum) / 5.0), 2)
        solar = max(0.0, round(850.0 * math.sin(math.pi * max(0.0, (day_frac - 0.25) * 2.0)), 1)) if 0.25 < day_frac < 0.75 else 0.0
        uv = round(solar / 100.0, 1)

        record_map = {
            "dateTime": ts,
            "usUnits": US_UNITS,
            "interval": INTERVAL_SEC // 60,
            "outTemp": out_temp,
            "inTemp": in_temp,
            "outHumidity": out_hum,
            "inHumidity": in_hum,
            "barometer": baro,
            "pressure": round(baro - 0.4, 3),
            "altimeter": baro,
            "windSpeed": wind_speed,
            "windDir": wind_dir,
            "windGust": wind_gust,
            "windGustDir": wind_dir,
            "rain": rain,
            "rainRate": rain_rate,
            "dewpoint": dewpoint,
            "windchill": out_temp,
            "heatindex": out_temp,
            "UV": uv,
            "radiation": solar,
        }
        rows.append(tuple(record_map[c] for c in cols))

    print(f"Inserting {len(rows):,} records into {DB_PATH}...")
    cur.executemany(sql, rows)
    conn.commit()
    conn.close()
    print("Done!")

if __name__ == "__main__":
    generate_backfill()
