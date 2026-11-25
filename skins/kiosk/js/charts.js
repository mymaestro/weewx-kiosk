// Use appConfig for weather data URLs, with local defaults
const appConfig = window.appConfig || {
    weatherDataUrl: 'data/weather.json',
    curvesJsonUrl: 'data/curves.json',
    forecastJsonUrl: 'data/forecast.json'
};
const weatherDataUrl = appConfig.weatherDataUrl;
const curvesJsonUrl = appConfig.curvesJsonUrl;
const forecastJsonUrl = appConfig.forecastJsonUrl;

// page prep: hide the warning banner and set auto-refresh timeouts
$(document).ready(function(){
    $("#warning-header").hide();
    setInterval('getCurrentWeatherData()', 300000); // Every 5 minutes
    setInterval('drawLineChart()', 300000); // Every 5 minutes
    setInterval('displayCurrentTime()', 60000); // Every 1 minute
    setInterval('getForecastData()', 10800000); // Every 3 hours
});

// Format a numeric value to a fixed number of decimals, matching the precision
// the templates used to emit as strings. Missing values arrive as JSON null;
// show the same "--" placeholder the page starts with instead of crashing.
function fmtNum(value, decimals) {
    if (value === null || value === undefined || isNaN(value)) {
        return "--";
    }
    return Number(value).toFixed(decimals);
}

// Format an epoch-seconds timestamp as a 12-hour clock time (the curves chart
// x-axis labels are hidden, but keep the shape stable for tooltips).
function formatEpochTime(epoch) {
    if (epoch === null || epoch === undefined) {
        return "";
    }
    return new Date(epoch * 1000).toLocaleTimeString();
}

// Display the current time
function displayCurrentTime() {
    var d = new Date();
    var h = d.getHours();
    var m = d.getMinutes();
    var p = h >= 12 ? 'pm' : 'am';
    h = (h > 12) ? (h % 12) : h;
    m = m < 10 ? '0'+m : m;
    var strTime = h + ':' + m + ' ' + p;
    $('#currentTime').text(strTime);
};
displayCurrentTime();

// fetch data from the weather server
function getCurrentWeatherData() {
    $.ajax({
        url: weatherDataUrl,
        success:
            function (result) {
                var t_now = new Date();
                console.log("getCurrentWeatherData at " + t_now);
                // Values now arrive as JSON numbers (or null when missing).
                // Keep raw numbers for comparisons and format for display with
                // the same precision the templates used to emit as strings.
                var currentTemperature = result.current.temperature;
                var currentTemperature2 = result.current.temperature2;
                var feelslikeTemperature = result.current.feelslike;
                var lastUpdate = result.current.datetime;
                var humidity = result.current.humidity;
                var currentHumidity2 = result.current.humidity2;
                var wind_chill = result.current.wind_chill; // not used
                var heat_index = result.current.heat_index; // not used
                var dewpoint = result.current.dewpoint;
                var wind_direction = result.current.wind_direction;
                var wind_direction_degrees = result.current.wind_direction_degrees;
                var wind_speed = result.current.wind_speed;
                var baromtrend = result.current.baromtrend;
                var rain_rate = result.current.rain_rate;
                var daily_rain = result.current.last24_rain;
                var last24_rain = result.current.last24_rain;
                var high_rain_rate = result.highs.rain_rate;
                var gust_speed = result.current.gust_speed;
                var gust_direction_degrees = result.current.gust_direction_degrees;

                // Barometer: round to 1 decimal as before, guarding null.
                var barometer = (result.current.barometer === null) ? "--"
                    : Math.round(result.current.barometer * 10) / 10;

                // Gust direction was zero-padded to 3 digits (e.g. "090").
                var gust_direction_display = (gust_direction_degrees === null) ? "--"
                    : String(Math.round(gust_direction_degrees)).padStart(3, "0");

                $("#rain_rate").text(fmtNum(rain_rate, 2));
                $("#high_rain_rate").text(fmtNum(high_rain_rate, 2));
                $("#high_rain_rate_time").text(formatEpochTime(result.highs.rain_rate_time));
                $("#last24_rain").text(fmtNum(last24_rain, 2));
                $("#daily_rain").text(fmtNum(last24_rain, 2));
                ( rain_rate > 0) ? $("#warning-header").show() : $("#warning-header").hide();
                ( daily_rain > 0 ) ? $("#rain-today").show() : $("#rain-today").hide();
                ( daily_rain > 0 ) ? $("#no-rain-today").hide() : $("#no-rain-today").show();

                $("#humidity").text(fmtNum(humidity, 0) + "%");
                $("#humidity2").text(fmtNum(humidity, 0) + "%");
                $("#barometer").text(barometer);
                $("#baromtrend").text(fmtNum(baromtrend, 3));
                $("#dewpoint").text(fmtNum(dewpoint, 1));
                $("#wind_direction").text(wind_direction);
                $("#wind_speed").text(fmtNum(wind_speed, 0));
                $("#gust_direction").text(gust_direction_display);
                $("#gust_speed").text(fmtNum(gust_speed, 0));

                $("#currentTemperature2").text(fmtNum(currentTemperature2, 1));
                $("#feelslikeTemperature").text(fmtNum(feelslikeTemperature, 1));
                $("#currentTemperature3").text(fmtNum(currentTemperature, 1));  // for the navbar
                $("#currentHumidity2").text(fmtNum(currentHumidity2, 0));
                var highTemperature = result.highs.temperature;
                $("#highTemperature").text(fmtNum(highTemperature, 1));
                $("#highTemperatureTime").text(formatEpochTime(result.highs.temperature_time));

                var lowTemperature = result.lows.temperature;
                $("#lowTemperature").text(fmtNum(lowTemperature, 1));
                $("#lowTemperatureTime").text(formatEpochTime(result.lows.temperature_time));

                // Set last update time in navbar (full date + time, as before)
                var aDate = new Date(lastUpdate * 1000);
                $('#lastUpdate').text(aDate.toLocaleString());
                $('#currentTemperature').text(fmtNum(currentTemperature, 1));
                console.log("Last update: " + aDate.toLocaleString());
            },
        error:(e) => {
            console.error("Error fetching current weather data: ", e);
            if (typeof showWarning === 'function') {
                showWarning('Unable to load current weather data. Please check your connection or source server.');
            }
        }
    });
};
getCurrentWeatherData();

// Draw the last 24 hours temperature data in a line chart
function drawLineChart() {
    "use strict";
    var processData = function (jsonData) {
        var labels = [];
        var temperature = [];
        var dewpoint = [];
        var windchill = [];
        var heat_index = [];
        jsonData.map(function (jdata) {
            // datetime is now epoch seconds; format to a time label (the
            // x-axis labels are hidden, so this only affects tooltips).
            labels.push(formatEpochTime(jdata.datetime));
            temperature.push(jdata.temp);
            dewpoint.push(jdata.dewpoint);
            heat_index.push(jdata.heat_index);
            windchill.push(jdata.windchill);
        });
        return {
            labels: labels,
            temperature: temperature,
            dewpoint: dewpoint,
            heat_index: heat_index,
	    windchill: windchill
        }
    };

    var $element1 = document.getElementById("tempGraph1");
    var ctx = $element1.getContext("2d");
    
    // Set dark background for the canvas
    $element1.style.backgroundColor = '#1a1a1a';

    $.ajax({
        url: curvesJsonUrl,
        dataType: 'json',
        success: function (results) {
        var processedData = processData(results.last24);
        var lineData = {
            labels: processedData.labels,
            datasets: [{
                label: 'Temperature',
                fill: false,
		borderColor: "#FFD700", // Gold
		borderWidth: 2,
	        pointRadius: 0,
                data: processedData.temperature
            }, {
                label: 'Dew point',
                fill: false,
		borderColor: "#00FF7F", // Spring green
		borderWidth: 2,
	        pointRadius: 0,
                data: processedData.dewpoint
            }, {
	        label: 'Wind chill',
	        fill: false,
		borderColor: "#87CEEB", // Sky blue
		borderWidth: 2,
	        pointRadius: 0,
	        data: processedData.windchill
	    }, {
	        label: 'Heat index',
	        fill: false,
		borderColor: "#FF6B6B", // Coral/light red
		borderWidth: 2,
	        pointRadius: 0,
	        data: processedData.heat_index
	    }]
        }
        var t_now = new Date();
        console.log("Linechart refresh at " + t_now);
        var myChart = new Chart(ctx, {
            type: 'line',
            data: lineData,
            options: {
                title: {
                    display: false,
                    text: "Today's temperature and dew point"
                },
                legend: {
                    labels: {
                        fontColor: '#FFFFFF'
                    }
                },
                scales: {
                    xAxes: [{
                        ticks: {
                            display: false,
                            fontColor: '#FFFFFF'
                        },
                        gridLines: {
                            color: '#555555'
                        }
                    }],
                    yAxes: [{
                        ticks: {
                            fontColor: '#FFFFFF'
                        },
                        gridLines: {
                            color: '#555555'
                        }
                    }]
                },
                plugins: {
                    filler: {
                        propagate: false
                    }
                },
                elements: {
                    point: {
                        radius: 0
                    }
                }
            }
        });
        },
        error:(e) => {
            console.error("Error fetching current weather data: ", e);
            if (typeof showWarning === 'function') {
                showWarning('Unable to load current weather data. Please check your connection or source server.');
            }
        }
    });
};
drawLineChart();

// Draw 7-day forecast page from weewx forecast plugin (NWS data)
// Weather icons from https://erikflowers.github.io/weather-icons/
// 
// Codes for sky cover
// --------------------------------------
// CL = Clear
// FW = Few Clouds
// SC = Scattered Clouds
// BK = Broken Clouds
// B1 = Mostly Cloudy
// B2 = Considerable Cloudiness
// OV = Overcast

// Codes for wind character
// --------------------------------------
// LT = Light
// GN = Gentle
// BZ = Breezy
// WY = Windy
// VW = Very Windy
// SD = Strong/Damaging
// HF = Hurricane Force

// Codes for types of precipitation (there can be more than one)
// --------------------------------------
// rain = Rain
// rainshwrs = Rain Showers
// sprinkles = Rain Sprinkles
// tstms = Thunderstorms
// drizzle = Drizzle
// snow = Snow
// snowshwrs = Snow Showers
// flurries = Snow Flurries
// sleet = Ice Pellets
// frzngrain = Freezing Rain
// frzngdrzl = Freezing Drizzle
// hail = Hail
//

// Show or hide the forecast carousel slide and its indicator.
function setForecastSlideVisible(visible) {
    var $slide = $(".carousel-item[name='forecast']");
    var $indicator = $("#weatherCarousel .carousel-indicators [data-bs-slide-to='5']");
    if (visible) {
        $slide.show();
        $indicator.show();
    } else {
        // If the hidden slide happens to be the active one, move to the first.
        if ($slide.hasClass("active")) {
            $slide.removeClass("active");
            $(".carousel-item").first().addClass("active");
            $("#weatherCarousel .carousel-indicators li").removeClass("active");
            $("#weatherCarousel .carousel-indicators [data-bs-slide-to='0']").addClass("active");
        }
        $slide.hide();
        $indicator.hide();
    }
}

function getForecastData() {
    $.ajax({
        url: forecastJsonUrl,
        success:
            function (result) {
                var t_now = new Date();
                console.log("getForecastData at " + t_now);
                // When the forecast extension isn't installed, the template
                // emits {"available": false}; hide the forecast slide instead
                // of erroring on the missing forecast array.
                if (!result || result.available === false || !result.forecast) {
                    console.log("Forecast data unavailable; hiding forecast slide.");
                    setForecastSlideVisible(false);
                    return;
                }
                setForecastSlideVisible(true);
                var forecastData = result.forecast;
                // Remove old data
                $("#forecastTable tbody tr").each(function() {
                    $(this).find("td").remove();
                });
                $("#forecastTable thead tr").each(function() {
                    $(this).find("th").remove();
                });
                for ( let i = 0; i < forecastData.length; i++ ) {
                    // var forecastCount = forecastData[i].count;
                    var forecastDate = forecastData[i].date;
                    var forecastDay = forecastData[i].day;
                    var forecastHitemp = forecastData[i].hitemp;
                    var forecastLotemp = forecastData[i].lotemp;
                    switch(forecastData[i].cover) {
                        case "CL": // "Clear"
                            var forecastCoverIcon = "wi-day-sunny";
                            break;
                        case "FW": // "Few clouds"
                            var forecastCoverIcon = "wi-day-sunny-overcast";
                            break;
                        case "SC": // "Scattered clouds"
                            var forecastCoverIcon = "wi-day-cloudy";
                            break;
                        case "BK": // "Broken clouds"
                            var forecastCoverIcon = "wi-day-cloudy";
                            break;
                        case "B1": // "Mostly cloudy"
                            var forecastCoverIcon = "wi-day-cloudy";
                            break;
                        case "B2": // "Considerable cloudiness"
                            var forecastCoverIcon = "wi-cloudy";
                            break;
                        case "OV": // "Overcast"
                            var forecastCoverIcon = "wi-cloud";
                            break;
                        default:
                            var forecastCoverIcon = "wi-day-sunny";
                    }

                    tdtext = '<th><h1 class="display-1 text-light"><i class="wi ' + forecastCoverIcon + '"></i></h1></th>';
                    $("#forecastrow1").append($(tdtext));

                    tdtext = '<td><h1><span class="badge bg-secondary">' + forecastDay + '</span></h1></td>';
                    $("#forecastrow2").append($(tdtext));
                    
                    tdtext = '<td><h4 class="text text-secondary">' + forecastDate + '</h4></td>';
                    $("#forecastrow3").append($(tdtext));

                    tdtext = '<td><h3 class="display-3 text-light">'+ forecastHitemp + '</h3></td>';
                    $("#forecastrow4").append($(tdtext));

                    tdtext = '<td><h5 class="display-5 text-secondary">' + forecastLotemp + '</h5></td>';
                    $("#forecastrow5").append($(tdtext));

                    if (isNaN(forecastData[i].precipchance)) {
                        tdtext = "<td></td>"; // No precipitation, send a blank cell
                    } else {
                        tdtext = '<td><h5 class="text-secondary">' + forecastData[i].precipchance + "%</h5></td>";
                    }
                    $("#forecastrow6").append($(tdtext));

                    var forecastPrecipTypes = "";
                    var forecastPrecipTypesArray = forecastData[i].preciptypes.split(/\s+/);
                    for (p of forecastPrecipTypesArray) {
                        switch ( p ) {
                            case "rain": // Rain
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-rain"></i>';
                                break;
                            case "rainshwrs": // Rain showers
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-showers"></i>';
                                break;
                            case "sprinkles": // Rain sprinkles
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-sprinkle"></i>';
                                break;
                            case "tstms": // Thunderstorms
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-thunderstorm"></i>';
                                break;
                            case "drizzle": // Drizzle
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-rain-mix"></i>';
                                break;
                            case "snow": // Snow
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-snow"></i>';
                                break;
                            case "snowshwrs": // Snow showers
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-snow-wind"></i>';
                                break;
                            case "flurries": // Snow flurries
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-snow"></i>';
                                break;
                            case "sleet": // Sleet
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-sleet"></i>';
                                break;
                            case "frzngrain": // Freezing rain
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-rain-mix"></i>';
                                break;
                            case "frzngdrzl": // Freezing drizzle
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-sleet"></i>';
                                break;
                            case "hail": // Hail
                                forecastPrecipTypes = forecastPrecipTypes + '<i class="wi wi-hail"></i>';
                                break;
                            default:
                                console.log("No precipitation types for " + forecastDate);
                        }
                    }
                    tdtext = '<td><h3 class="text-light">'+ forecastPrecipTypes + "</h3></td>";
                    $("#forecastrow7").append($(tdtext));

                    //switch(forecastData[i].wind) {
                    //    case "":
                    //        var forecastWind = "Calm"; // wi-day-sunny
                    //        break;
                    //    case "LT":
                    //        var forecastWind = "Light"; // wi-day-light-wind
                    //       break;
                    //    case "GN":
                    //        var forecastWind = "Gentle"; 
                    //        break;
                    //    case "BZ":
                    //        var forecastWind = "Breezy";
                    //        break;
                    //    case "WY":
                    //        var forecastWind = "Windy";
                    //        break;
                    //    case "VW":
                    //        var forecastWind = "Very Windy";
                    //        break;
                    //   case "SD":
                    //        var forecastWind = "Strong Damaging";
                    //        break;
                    //    case "HF":
                    //        var forecastWind = "Hurricane Force";
                    //        break;
                    //    default:
                    //        var forecastWind = "N/A";
                    //}
                    var forecastWindDir = forecastData[i].winddir;
                    var forecastWindMax = forecastData[i].windspeedmax;
                    var forecastWindMin = forecastData[i].windspeedmin;
                    if (isNaN(forecastWindMax) || isNaN(forecastWindMin)) {
                        tdtext = "<td></td>"; // No wind info provided
                    } else {
                        tdtext = '<td><h4 class="text-warning">' + forecastWindDir + " " + forecastWindMin + "-" + forecastWindMax + '</h4></td>';
                    }
                    $("#forecastrow8").append($(tdtext));
                }
            }
    });
};
getForecastData();

// Example AJAX/fetch usage for weather data
function fetchWeatherData() {
    fetch(weatherDataUrl)
        .then(response => {
            if (!response.ok) throw new Error('Network response was not ok');
            return response.text();
        })
        .then(xmlText => {
            // ...parse and use xmlText...
        })
        .catch(error => {
            if (typeof showWarning === 'function') {
                showWarning('Unable to load weather data. Please check your connection or source server.');
            }
            console.error('Weather data fetch error:', error);
        });
}
