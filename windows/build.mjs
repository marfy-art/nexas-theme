// node windows/build.mjs : makes windows/NEXUS.exe with the C# compiler that is part of every Windows. Nothing to install.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, 'NEXUS.exe')
execFileSync(path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/target:winexe', '/optimize+', '/codepage:65001', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/out:' + out, path.join(here, 'Nexus.cs'), path.join(here, 'Theme.cs')], { stdio: 'inherit' })
console.log('Done: ' + out)
