@echo off
:: Stop MySQL service
net stop MySQL80

:: Create init file to reset root password
echo ALTER USER 'root'@'localhost' IDENTIFIED BY 'root'; > "%TEMP%\mysql_init.txt"
echo FLUSH PRIVILEGES; >> "%TEMP%\mysql_init.txt"

:: Start MySQL with init file
"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqld" --init-file="%TEMP%\mysql_init.txt" --console --skip-grant-tables &
timeout /t 5

:: Connect and reset password
"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql" -u root -e "FLUSH PRIVILEGES; ALTER USER 'root'@'localhost' IDENTIFIED BY 'root';"

:: Kill mysqld
taskkill /f /im mysqld.exe

:: Restart MySQL service normally
net start MySQL80

echo Password reset complete!
del "%TEMP%\mysql_init.txt"
pause
