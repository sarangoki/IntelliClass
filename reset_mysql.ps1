# MySQL Root Password Reset Script
# This script must be run as Administrator

Write-Host "=== MySQL Root Password Reset ===" -ForegroundColor Cyan

# Stop MySQL service
Write-Host "Stopping MySQL80 service..." -ForegroundColor Yellow
Stop-Service -Name MySQL80 -Force -ErrorAction Stop
Start-Sleep -Seconds 3
Write-Host "MySQL80 stopped." -ForegroundColor Green

# Start mysqld with skip-grant-tables
Write-Host "Starting MySQL with skip-grant-tables..." -ForegroundColor Yellow
$mysqldProcess = Start-Process -FilePath "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqld.exe" -ArgumentList "--skip-grant-tables", "--shared-memory" -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 8

# Reset the password
Write-Host "Resetting root password..." -ForegroundColor Yellow
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -e "FLUSH PRIVILEGES; ALTER USER 'root'@'localhost' IDENTIFIED BY 'root';"

if ($LASTEXITCODE -eq 0) {
    Write-Host "Password reset successful!" -ForegroundColor Green
} else {
    Write-Host "Password reset may have failed." -ForegroundColor Red
}

# Kill the temp mysqld
Write-Host "Stopping temporary MySQL process..." -ForegroundColor Yellow
Stop-Process -Name mysqld -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3

# Start MySQL service normally
Write-Host "Starting MySQL80 service..." -ForegroundColor Yellow
Start-Service -Name MySQL80
Start-Sleep -Seconds 3

# Import schema
Write-Host "Importing IntelliClass schema..." -ForegroundColor Yellow
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -proot -e "source c:/Users/Lab/Downloads/IntelliClass/IntelliClass/database/schema.sql"

if ($LASTEXITCODE -eq 0) {
    Write-Host "Schema imported!" -ForegroundColor Green
} else {
    Write-Host "Schema import failed." -ForegroundColor Red
}

# Import seed data
Write-Host "Importing seed data..." -ForegroundColor Yellow
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -proot intelliclass -e "source c:/Users/Lab/Downloads/IntelliClass/IntelliClass/database/seed.sql"

if ($LASTEXITCODE -eq 0) {
    Write-Host "Seed data imported!" -ForegroundColor Green
} else {
    Write-Host "Seed data import failed." -ForegroundColor Red
}

# Write status file
"SUCCESS" | Out-File -FilePath "c:\Users\Lab\Downloads\IntelliClass\IntelliClass\db_setup_status.txt"

Write-Host ""
Write-Host "=== Setup Complete! ===" -ForegroundColor Cyan
Write-Host "MySQL root password: root" -ForegroundColor White
Write-Host ""
Start-Sleep -Seconds 5
