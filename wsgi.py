# ========================================================
# AS GAMES - WSGI Production Entry Point (PythonAnywhere / cPanel / Gunicorn)
# ========================================================

import os
import sys

# Add project root directory to Python Path
PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))
if PROJECT_DIR not in sys.path:
    sys.path.insert(0, PROJECT_DIR)

# Import the Flask application object
from server import app as application

if __name__ == "__main__":
    from server import socketio
    socketio.run(application, host="0.0.0.0", port=5000, debug=False)
