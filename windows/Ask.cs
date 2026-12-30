// Ctrl+Alt+A anywhere: a small field for a question to Claude or ChatGPT. The answer opens in the user's own browser, with their own account.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

class Ask : Form {
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, int mod, int key);
  [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  class Ear : NativeWindow { protected override void WndProc(ref Message m) { if (m.Msg == 0x312) Open(); base.WndProc(ref m); } }

  static Ear ear; static Ask one;
  static string Who { get { using (var k = Registry.CurrentUser.OpenSubKey(@"Software\NEXUS")) return k != null && "ChatGPT".Equals(k.GetValue("Ask")) ? "ChatGPT" : "Claude"; } set { using (var k = Registry.CurrentUser.CreateSubKey(@"Software\NEXUS")) k.SetValue("Ask", value); } }
  public static bool Listen() { ear = new Ear(); ear.CreateHandle(new CreateParams()); return RegisterHotKey(ear.Handle, 1, 0x4003, 0x41); } // false when another program already has these keys
  public static void Stop() { if (ear != null) { UnregisterHotKey(ear.Handle, 1); ear.DestroyHandle(); ear = null; } }
  public static void Open() { if (one != null) { one.Close(); return; } one = new Ask(); one.Show(); SetForegroundWindow(one.Handle); one.box.Focus(); }
  public static string Link(string who, string q) { return (who == "ChatGPT" ? "https://chatgpt.com/?q=" : "https://claude.ai/new?q=") + Uri.EscapeDataString(q); }

  readonly TextBox box; readonly Label who, hint; readonly Color back, ink;
  Ask() {
    var s = Screen.FromPoint(Cursor.Position); float z = Dpi.Of(s); back = global::Dock.Tint; ink = back.GetBrightness() > .6 ? Color.FromArgb(24, 34, 42) : Color.White;
    Text = "Ask AI"; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; KeyPreview = true; AutoScaleMode = AutoScaleMode.None; StartPosition = FormStartPosition.Manual; BackColor = back; int w = (int)(600 * z), h = (int)(60 * z);
    Bounds = new Rectangle(s.Bounds.X + (s.Bounds.Width - w) / 2, s.Bounds.Y + s.Bounds.Height / 4, w, h);
    var font = new Font("Segoe UI", 18 * z, GraphicsUnit.Pixel);
    who = new Label { Text = Who, AutoSize = false, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI Semibold", 14 * z, GraphicsUnit.Pixel), ForeColor = ink, BackColor = back, Cursor = Cursors.Hand, AccessibleName = "Switch between Claude and ChatGPT", Bounds = new Rectangle(w - (int)(106 * z), 0, (int)(92 * z), h) };
    box = new TextBox { BorderStyle = BorderStyle.None, Font = font, ForeColor = ink, BackColor = back, MaxLength = 1500, AccessibleName = "Your question" }; box.SetBounds((int)(26 * z), (h - box.PreferredHeight) / 2, w - (int)(140 * z), box.PreferredHeight);
    who.Click += (a, b) => Swap(); hint = new Label { AutoSize = false, Font = font, BackColor = back, ForeColor = Color.FromArgb((ink.R * 7 + back.R * 3) / 10, (ink.G * 7 + back.G * 3) / 10, (ink.B * 7 + back.B * 3) / 10), TextAlign = ContentAlignment.MiddleLeft, Cursor = Cursors.IBeam, Bounds = new Rectangle(box.Left + (int)(3 * z), box.Top, box.Width - (int)(3 * z), box.Height) };
    hint.Click += (a, b) => box.Focus(); box.TextChanged += (a, b) => hint.Visible = box.Text == ""; Controls.Add(hint); Controls.Add(box); Controls.Add(who); Deactivate += (a, b) => Close();
    using (var p = global::Dock.Round(new RectangleF(0, 0, w, h), h / 2f - 1)) Region = new Region(p);
    Hint();
  }
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80; return p; } }
  void Hint() { hint.Text = "Ask " + who.Text + ". Tab changes who answers"; }
  void Swap() { who.Text = who.Text == "Claude" ? "ChatGPT" : "Claude"; Who = who.Text; Hint(); box.Focus(); }
  protected override bool ProcessCmdKey(ref Message m, Keys k) {
    if (k == Keys.Escape) { Close(); return true; } if (k == Keys.Tab) { Swap(); return true; }
    if (k == Keys.Enter) { string q = box.Text.Trim(); if (q != "") { string u = Link(who.Text, q); Close(); try { Process.Start(u); } catch (System.ComponentModel.Win32Exception) { } } return true; }
    return base.ProcessCmdKey(ref m, k);
  }
  protected override void OnFormClosed(FormClosedEventArgs e) { base.OnFormClosed(e); one = null; Dispose(); }
}
