@echo off
title AS GAMES - Color Prediction & Lottery Platform
cd /d "%~dp0"
echo ========================================================
echo               AS GAMES PRODUCTION SERVER
echo ========================================================
echo Player App:   http://localhost:5000
echo Admin Portal: http://localhost:5000/admin
echo Admin Login:  Username: admin  ^|  Password: admin123456
echo ========================================================
python server.py
pause
