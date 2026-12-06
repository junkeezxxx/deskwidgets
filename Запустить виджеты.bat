@echo off
chcp 65001 >nul
set "SCRIPT=%~dp0desktop\deskwidgets.py"

where pyw >nul 2>nul && (start "" pyw "%SCRIPT%" --no-settings & exit /b)
where pythonw >nul 2>nul && (start "" pythonw "%SCRIPT%" --no-settings & exit /b)
where py >nul 2>nul && (start "" py "%SCRIPT%" --no-settings & exit /b)
where python >nul 2>nul && (python "%SCRIPT%" --no-settings & exit /b)

for /d %%D in ("%LocalAppData%\Programs\Python\Python3*") do (
    if exist "%%D\pythonw.exe" (start "" "%%D\pythonw.exe" "%SCRIPT%" --no-settings & exit /b)
)

echo Python не найден.
echo Установи его с https://www.python.org/downloads/
echo При установке поставь галочку "Add python.exe to PATH".
pause
