// The laptop's own Wi-Fi (Windows "Mobile hotspot"), so a phone can connect without a router.
// Uses the name and password already set in Windows. Only the band is set to 5 GHz while NEXUS uses it, because that is much faster.
import { execFile } from 'node:child_process'

const SCRIPT = [
  "$ErrorActionPreference='Stop'",
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
  'function Say($o){[Console]::Write(($o|ConvertTo-Json -Compress));exit}',
  'try{',
  'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
  '[void][Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]',
  '[void][Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]',
  '$N=[Windows.Networking.Connectivity.NetworkInformation];$T=[Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]',
  '$p=$N::GetInternetConnectionProfile()',
  "if(-not $p){foreach($q in $N::GetConnectionProfiles()){try{if([string]$T::GetTetheringCapabilityFromConnectionProfile($q) -eq 'Enabled'){$p=$q;break}}catch{}}}",
  "if(-not $p){Say @{ok=$false;why='NoProfile'}}",
  '$cap=[string]$T::GetTetheringCapabilityFromConnectionProfile($p)',
  "if($cap -ne 'Enabled'){Say @{ok=$false;why=$cap}}",
  '$m=$T::CreateFromConnectionProfile($p);$was=[string]$m.TetheringOperationalState',
  "if($env:NX_MODE -eq 'can'){Say @{ok=$true;was=$was}}",
  "$as=@([System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1'})[0].MakeGenericMethod([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])",
  "$act=@([System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'})[0]",
  'function Band($b){$c=$m.GetCurrentAccessPointConfiguration();$c.Band=[Windows.Networking.NetworkOperators.TetheringWiFiBand]$b;$t=$act.Invoke($null,@($m.ConfigureAccessPointAsync($c)));[void]$t.Wait(10000)}',
  "if($env:NX_MODE -eq 'off'){if($env:NX_REST -eq '1'){try{$T::EnableNoConnectionsTimeout()}catch{}};if($was -ne 'Off'){$t=$as.Invoke($null,@($m.StopTetheringAsync()));[void]$t.Wait(20000)};if($env:NX_BAND -match '^[0-3]$'){try{Band ([int]$env:NX_BAND)}catch{}};Say @{ok=$true}}",
  '$band=$null',
  "if($was -ne 'On'){try{$old=[int]$m.GetCurrentAccessPointConfiguration().Band;if($old -ne 2){Band 2;$band=$old}}catch{}}",
  "function Go{$t=$as.Invoke($null,@($m.StartTetheringAsync()));if(-not $t.Wait(20000)){return 'Timeout'};return [string]$t.Result.Status}",
  "if($was -ne 'On'){$s=Go;if($s -ne 'Success' -and $band -ne $null){Band $band;$band=$null;$s=Go};if($s -ne 'Success'){Say @{ok=$false;why=$s}}}", // no 5 GHz here: the old band again
  // Windows normally stops it after 5 minutes without a phone, which looks like a Wi-Fi that keeps dropping
  '$rest=$false;try{if($T::IsNoConnectionsTimeoutEnabled()){$T::DisableNoConnectionsTimeout();$rest=-not $T::IsNoConnectionsTimeoutEnabled()}}catch{}',
  '$c=$m.GetCurrentAccessPointConfiguration()',
  'Say @{ok=$true;was=$was;ssid=$c.Ssid;pass=$c.Passphrase;band=$band;rest=$rest}',
  '}catch{Say @{ok=$false;why=$_.Exception.Message}}',
].join('\n')

// mode: 'can' only looks, 'on' and 'off' switch it
export function hotspot(mode, band, rest) {
  if (process.env.NEXUS_HOTSPOT === 'fake') return Promise.resolve({ ok: true, was: 'Off', ssid: 'Test; Wi-Fi', pass: 'secret:12' }) // for the tests
  if (process.platform !== 'win32') return Promise.resolve({ ok: false, why: 'NotWindows' })
  return new Promise(done => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], { env: { ...process.env, NX_MODE: mode, NX_BAND: String(band ?? ''), NX_REST: rest ? '1' : '' }, windowsHide: true, timeout: 70e3 }, (e, out) => {
    try { done(JSON.parse(out)) } catch { done({ ok: false, why: 'NoAnswer' }) }
  }))
}

// Is a phone on it now? Windows remembers phones that have left, so each one also has to answer.
export const joined = async ip => {
  if (process.platform !== 'win32' || process.env.NEXUS_HOTSPOT) return false
  const run = (cmd, args) => new Promise(done => execFile(cmd, args, { windowsHide: true, timeout: 5e3 }, (_, out) => done(String(out))))
  const net = ip.split('.').slice(0, 3).join('.') + '.', near = []
  for (const l of (await run('arp', ['-a', '-N', ip])).split('\n')) {
    const m = /^\s*(\d+\.\d+\.\d+\.\d+)\s+([0-9a-f]{2}(?:-[0-9a-f]{2}){5})/i.exec(l)
    if (m && m[1].startsWith(net) && m[1] !== ip && !m[1].endsWith('.255') && !/^(ff-ff|01-00)/i.test(m[2])) near.push(m[1])
  }
  return (await Promise.all(near.slice(0, 8).map(a => run('ping', ['-n', '2', '-w', '1500', a])))).some(t => /TTL=/i.test(t))
}

const quote = s => s.replace(/([\\;,":])/g, '\\$1')
export const wifiText = (ssid, pass) => `WIFI:T:WPA;S:${quote(ssid)};P:${quote(pass)};;`

export const WHY = {
  NoProfile: 'Windows needs one Wi-Fi or cable connection before it can start its own Wi-Fi.', WiFiDeviceOff: 'Wi-Fi is off on this laptop. Turn it on first.',
  DisabledByGroupPolicy: 'Windows settings on this laptop do not allow it.', DisabledByHardwareLimitation: 'The Wi-Fi card in this laptop cannot do it.', Timeout: 'Windows took too long to start it.',
}
