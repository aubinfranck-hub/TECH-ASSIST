param([Parameter(Mandatory)][string]$Executable)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TechAssistTestWindow {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr FindWindow(string className, string windowName);
}
'@

function Wait-For($description, [scriptblock]$probe) {
    $until = [DateTime]::UtcNow.AddSeconds(20)
    do {
        if ($agent.HasExited) { throw "L’essai s’est fermé avant $description (code $($agent.ExitCode))." }
        try {
            $value = & $probe
            if ($value) { return $value }
        } catch [System.Windows.Automation.ElementNotAvailableException] {
            # La barre remplace ses boutons quand le client choisit ou annule.
        }
        Start-Sleep -Milliseconds 150
    } while ([DateTime]::UtcNow -lt $until)
    throw "Délai dépassé en attendant $description."
}

function Find-Control($name) {
    $byName = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, $name)
    $item = $bar.FindFirst([Windows.Automation.TreeScope]::Descendants, $byName)
    if ($item -and $item.Current.IsEnabled -and !$item.Current.IsOffscreen) { return $item }
}

$errorLog = Join-Path ([IO.Path]::GetTempPath()) ('techassist-' + [guid]::NewGuid() + '.log')
$agent = Start-Process -FilePath (Resolve-Path $Executable).Path -ArgumentList '--essai-pilote' -PassThru -WindowStyle Minimized -RedirectStandardError $errorLog
try {
    $bar = Wait-For 'la fenêtre de cet essai' {
        $handle = [TechAssistTestWindow]::FindWindow([NullString]::Value, 'Tech Assist — NTIC STRATEGY')
        if ($handle -ne [IntPtr]::Zero) {
            $window = [Windows.Automation.AutomationElement]::FromHandle($handle)
            $ownerProcess = $window.Current.ProcessId
            if (Get-CimInstance Win32_Process -Filter "ProcessId = $ownerProcess AND ParentProcessId = $($agent.Id)") {
                return $window
            }
        }
    }
    $field = Wait-For 'le champ de saisie' { Find-Control 'Votre message' }
    $field.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('Téléchargements')
    $send = Wait-For 'le bouton Envoyer' { Find-Control 'Envoyer' }
    $send.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
    [void](Wait-For 'le choix du guidage' { Find-Control 'Montrez-moi' })
    [void](Wait-For 'le choix du clic' { Find-Control 'Cliquez pour moi' })
    $stop = Wait-For 'le bouton Arrêter' { Find-Control 'Arrêter' }
    $stop.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
    [void](Wait-For 'le retour à la saisie' { Find-Control 'Votre message' })
    $bar.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern).Close()
    if (!$agent.WaitForExit(10000) -or $agent.ExitCode -ne 0) { throw 'Fermeture incorrecte de la session.' }
    Write-Output 'Barre vérifiée : saisie, deux modes, arrêt, nouvelle demande et fermeture.'
} catch {
    if (Test-Path $errorLog) { Get-Content $errorLog -Tail 12 }
    if (!$agent.HasExited) {
        $children = Get-CimInstance Win32_Process -Filter "ParentProcessId = $($agent.Id)"
        foreach ($child in $children) {
            $process = Get-Process -Id $child.ProcessId -ErrorAction SilentlyContinue
            Write-Output "Processus de cet essai : $($child.Name), fenêtre « $($process.MainWindowTitle) », handle $($process.MainWindowHandle)."
        }
    }
    throw
} finally {
    if (!$agent.HasExited) { $agent.Kill($true) }
    $agent.Dispose()
    Remove-Item -LiteralPath $errorLog -ErrorAction SilentlyContinue
}
