param([Parameter(Mandatory)][string]$Executable)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes

function Wait-For($description, [scriptblock]$probe) {
    $until = [DateTime]::UtcNow.AddSeconds(20)
    do {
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

$agent = Start-Process -FilePath (Resolve-Path $Executable).Path -ArgumentList '--essai-pilote' -PassThru -WindowStyle Hidden
try {
    $bar = Wait-For 'la fenêtre de cet essai' {
        $children = Get-CimInstance Win32_Process -Filter "ParentProcessId = $($agent.Id) AND Name = 'powershell.exe'"
        foreach ($child in $children) {
            $byProcess = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ProcessIdProperty, [int]$child.ProcessId)
            $window = [Windows.Automation.AutomationElement]::RootElement.FindFirst([Windows.Automation.TreeScope]::Children, $byProcess)
            if ($window -and $window.Current.Name -like 'Tech Assist*') { return $window }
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
} finally {
    if (!$agent.HasExited) { $agent.Kill($true) }
    $agent.Dispose()
}
