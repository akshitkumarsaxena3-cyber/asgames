# AS GAMES - PythonAnywhere Deployment Guide

Yeh guide step-by-step batati hai ke aap **AS Games** (`server.py` + SQLite + Win Go + Satta King + Ludo) ko **PythonAnywhere** par free ya paid hosting par kaise live deploy kar sakte hain.

---

## Step 1: PythonAnywhere Par Account Banayein
1. [www.pythonanywhere.com](https://www.pythonanywhere.com) par jayein aur **Sign up for a free Beginner account** par click karein.
2. Apna **Username**, **Email**, aur **Password** set karein.
   > **Note:** Jo username aap rakhenge, aapki website ka link wahi hoga, jaise: `https://apna-username.pythonanywhere.com`.

---

## Step 2: Code Upload Karein

### Tareeqa A: ZIP File Se (Sab Se Asaan)
1. Apne computer par `asgames` folder ko zip kar lein (`asgames.zip`).
2. PythonAnywhere dashboard par **Files** tab par click karein.
3. `/home/apna-username/` directory mein **Upload a file** button se `asgames.zip` upload karein.
4. PythonAnywhere par **Consoles** tab par click karein aur **Bash** console kholein.
5. Bash console mein yeh command chalayein:
   ```bash
   unzip asgames.zip -d asgames
   cd ~/asgames
   ```

### Tareeqa B: Git Clone Se (Agar GitHub Par Hai)
1. PythonAnywhere **Consoles** -> **Bash** kholein.
2. Command chalayein:
   ```bash
   git clone <apna-github-repo-url> asgames
   cd ~/asgames
   ```

---

## Step 3: Required Libraries Install Karein
Bash console ke andar (folder `~/asgames` mein rehte hue) yeh command run karein:

```bash
pip install -r requirements.txt
```

Is se tamam required packages install ho jayenge:
- `Flask`
- `flask-socketio`
- `python-socketio`
- `simple-websocket`
- `requests`
- `beautifulsoup4`

---

## Step 4: Web App Create Karein
1. PythonAnywhere dashboard par **Web** tab par jayein.
2. **Add a new web app** par click karein.
3. Domain name confirm karein (`apna-username.pythonanywhere.com`) -> **Next**.
4. Select Python Web framework: **Manual configuration** select karein (Flask auto-template select mat karein).
5. Python version: **Python 3.10** ya **3.11** select karein -> **Next**.

---

## Step 5: Web Tab Settings Configure Karein

Web tab ke andar neeche scroll karein aur yeh set karein:

### 1. Code Directory:
- **Source code:** `/home/apna-username/asgames`
- **Working directory:** `/home/apna-username/asgames`

### 2. WSGI Configuration File:
- Web tab mein **WSGI configuration file** link par click karein (jaise `/var/www/apna-username_pythonanywhere_com_wsgi.py`).
- Andar ka sara purana code mita kar sirf yeh code paste karein:

```python
import sys
import os

# Set project directory
project_home = '/home/apna-username/asgames'
if project_home not in sys.path:
    sys.path.insert(0, project_home)

# Import Flask app as WSGI application
from server import app as application
```
*(Yahan `apna-username` ki jagah apna asli PythonAnywhere username likhein)*
- Upar **Save** button dabayein.

### 3. Static Files (Bohat Zaroori):
Web tab mein neeche **Static files** section mein 1 row add karein:
- **URL:** `/static/`
- **Directory:** `/home/apna-username/asgames/static/`

---

## Step 6: Website Reload & Live Launch
1. Web tab par upar wapis jayein.
2. Bada green button **Reload apna-username.pythonanywhere.com** dabayein.
3. Ab browser mein apna link kholein:
   ```
   https://apna-username.pythonanywhere.com
   ```
4. Mubarak ho! **AS Games** live chal raha hoga!

---

## Super Admin Panel Details:
- **Admin URL:** `https://apna-username.pythonanywhere.com/admin`
- **Default Phone / ID:** `03001234567`
- **Default Password:** `admin123`
- Admin panel par aapko:
  - Players ki list aur unke **plain passwords** dikhenge.
  - Satta King live results aur manual number entry milegi.
  - Win Go game control & smart house edge milega.
  - Ludo AI bot mode aur platform commission controls milenge.
  - Deposit & Withdrawal approval queue milegi.

---

## Tips & Troubleshooting:
1. **Database Location:** Database file `asgames.db` project folder ke andar auto-create hoti hai aur users ka data permanently save rehta hai.
2. **Error Logs:** Agar website par koi masla aaye, to Web tab mein **Error log** link par click karke check kar sakte hain.
