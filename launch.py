"""One-click local launch for Windows. Reuse an existing WeatherGPT server."""
import threading
import webbrowser
from urllib.request import urlopen

from app import app

URL = "http://127.0.0.1:5050/"


def main():
    try:
        with urlopen(URL, timeout=2) as response:
            if "WeatherGPT" in response.read().decode():
                webbrowser.open(URL)
                return
    except OSError:
        pass
    print("Open", URL, "and keep this window open. Press Ctrl+C to stop.")
    threading.Timer(1.5, webbrowser.open, args=(URL,)).start()
    app.run(host="127.0.0.1", port=5050, threaded=True)


if __name__ == "__main__":
    main()
