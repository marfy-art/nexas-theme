// node windows/build.mjs : makes windows/NEXUS.exe and NEXUS-helper.exe with the C# compiler that is part of every Windows. Nothing to install.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), net = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319'), meta = path.join(process.env.WINDIR, 'System32', 'WinMetadata')
const make = (out, files, refs, more = []) => { execFileSync(path.join(net, 'csc.exe'), ['/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', ...more, ...refs.map(r => '/r:' + r), '/out:' + path.join(here, out), ...files.map(f => path.join(here, f))], { stdio: 'inherit' }); console.log('Done: ' + out) }
const test = process.argv.includes('--test'), only = process.argv.slice(2).find(a => a.endsWith('.exe'))
if (!only || only === 'NEXUS-helper.exe') make('NEXUS-helper.exe', ['Helper.cs', 'Wins.cs', 'Wifi.cs', 'Thumb.cs', 'Shell.cs', 'Notes.cs', 'Dpi.cs'], ['System.Core.dll', 'System.Windows.Forms.dll', 'Microsoft.VisualBasic.dll', 'System.Drawing.dll', 'System.Management.dll', 'System.Web.Extensions.dll', 'System.Runtime.dll', 'System.Runtime.WindowsRuntime.dll', 'System.Runtime.InteropServices.WindowsRuntime.dll', ...['Foundation', 'Devices', 'Media', 'Storage', 'UI', 'ApplicationModel', 'Data'].map(n => path.join(meta, `Windows.${n}.winmd`))])
if (!only || only === 'NEXUS.exe') make(test ? 'NEXUS-test.exe' : 'NEXUS.exe', ['Nexus.cs', 'Theme.cs', 'Bar.cs', 'Dock.cs', 'Isle.cs', 'Ask.cs', 'Dpi.cs', 'Wins.cs'], ['System.Core.dll', 'System.Web.Extensions.dll', 'Microsoft.CSharp.dll', 'System.Windows.Forms.dll', 'System.Drawing.dll'], test ? ['/define:TEST'] : [])
