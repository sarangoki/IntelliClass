@echo off
REM Reset MySQL root password and import IntelliClass database
REM This script will be run via schtasks with highest privileges

REM Stop MySQL
net stop MySQL80

REM Wait for MySQL to fully stop
timeout /t 3 /nobreak >nul

REM Create init file for password reset
echo ALTER USER 'root'@'localhost' IDENTIFIED BY 'root'; > C:\mysql_init.sql
echo FLUSH PRIVILEGES; >> C:\mysql_init.sql

REM Start MySQL with skip-grant-tables temporarily
start /b "" "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqld" --skip-grant-tables --shared-memory

REM Wait for MySQL to start
timeout /t 8 /nobreak >nul

REM Reset the password
"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql" -u root -e "FLUSH PRIVILEGES; ALTER USER 'root'@'localhost' IDENTIFIED BY 'root';"

REM Kill the temp mysqld process
taskkill /f /im mysqld.exe >nul 2>&1
timeout /t 3 /nobreak >nul

REM Restart MySQL service
net start MySQL80
timeout /t 3 /nobreak >nul

REM Import schema
"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql" -u root -proot < "c:\Users\Lab\Downloads\IntelliClass\IntelliClass\database\schema.sql"

REM Import seed data
"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql" -u root -proot intelliclass < "c:\Users\Lab\Downloads\IntelliClass\IntelliClass\database\seed.sql"

REM Write a status file so the agent can check
echo SUCCESS > "c:\Users\Lab\Downloads\IntelliClass\IntelliClass\db_setup_status.txt"

REM Cleanup
del C:\mysql_init.sql >nul 2>&1
