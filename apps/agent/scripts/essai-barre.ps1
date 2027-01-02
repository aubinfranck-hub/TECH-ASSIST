param([Parameter(Mandatory)][string]$Executable)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
public static class TechAssistTestWindow {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr FindWindow(string className, string windowName);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hwnd, StringBuilder name, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, UIntPtr wparam, string text, uint flags, uint timeout, out UIntPtr result);

    public static bool IsTextBox(IntPtr hwnd) {
        var name = new StringBuilder(256);
        GetClassName(hwnd, name, name.Capacity);
        string value = name.ToString();
        return value.Equals("Edit", StringComparison.OrdinalIgnoreCase) ||
               value.StartsWith("WindowsForms10.EDIT.", StringComparison.OrdinalIgnoreCase);
    }
    private static void Send(IntPtr hwnd, uint message, string text) {
        UIntPtr result;
        if (SendMessageTimeout(hwnd, message, UIntPtr.Zero, text, 2, 3000, out result) == IntPtr.Zero)
            throw new Win32Exception(Marshal.GetLastWin32Error());
    }
    public static void WriteText(IntPtr edit, string text) { Send(edit, 0x000C, text); } // WM_SETTEXT
    public static void Press(IntPtr button) { Send(button, 0x00F5, null); } // BM_CLICK
    public static void Close(IntPtr form) { Send(form, 0x0010, null); } // WM_CLOSE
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

function Find-MessageField {
    # Les anciens fournisseurs WinForms peuvent exposer la zone Edit comme un simple panneau.
    $controls = $bar.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition)
    foreach ($item in $controls) {
        $info = $item.Current
        if ($info.IsEnabled -and !$info.IsOffscreen -and [TechAssistTestWindow]::IsTextBox([IntPtr]$info.NativeWindowHandle)) {
            return $item
        }
    }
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
    $field = Wait-For 'le champ de saisie' { Find-MessageField }
    [TechAssistTestWindow]::WriteText([IntPtr]$field.Current.NativeWindowHandle, 'Téléchargements')
    $send = Wait-For 'le bouton Envoyer' { Find-Control 'Envoyer' }
    [TechAssistTestWindow]::Press([IntPtr]$send.Current.NativeWindowHandle)
    [void](Wait-For 'le choix du guidage' { Find-Control 'Montrez-moi' })
    [void](Wait-For 'le choix du clic' { Find-Control 'Cliquez pour moi' })
    $stop = Wait-For 'le bouton Arrêter' { Find-Control 'Arrêter' }
    [TechAssistTestWindow]::Press([IntPtr]$stop.Current.NativeWindowHandle)
    [void](Wait-For 'le retour à la saisie' { Find-MessageField })
    [void](Wait-For 'la prochaine demande' { Find-Control 'Votre demande' })
    [TechAssistTestWindow]::Close([IntPtr]$bar.Current.NativeWindowHandle)
    if (!$agent.WaitForExit(10000) -or $agent.ExitCode -ne 0) { throw 'Fermeture incorrecte de la session.' }
    Write-Output 'Barre vérifiée : saisie, deux modes, arrêt, nouvelle demande et fermeture.'
} catch {
    if (Test-Path $errorLog) { Get-Content $errorLog -Tail 12 }
    if ($bar -and !$agent.HasExited) {
        Write-Output "Barre : $($bar.Current.BoundingRectangle), hors écran : $($bar.Current.IsOffscreen)."
        $controls = $bar.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition)
        foreach ($control in ($controls | Select-Object -First 32)) {
            $info = $control.Current
            Write-Output "Contrôle d’essai : $($info.ClassName), $($info.Name), $($info.AutomationId), hors écran : $($info.IsOffscreen), actif : $($info.IsEnabled)."
        }
    }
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
