Set objShell = CreateObject("Shell.Application")
objShell.ShellExecute "powershell.exe", "-ExecutionPolicy Bypass -File ""c:\Users\Lab\Downloads\IntelliClass\IntelliClass\reset_mysql.ps1""", "c:\Users\Lab\Downloads\IntelliClass\IntelliClass", "runas", 1
