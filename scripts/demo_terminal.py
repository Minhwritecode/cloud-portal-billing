"""Open a small X11 terminal for the commands shown in the lab recording."""
import sys

import gi

gi.require_version('Gtk', '3.0')
gi.require_version('Vte', '2.91')
from gi.repository import GLib, Gtk, Pango, Vte

window = Gtk.Window(title=sys.argv[1])
window.set_default_size(1030, 560)
term = Vte.Terminal()
term.set_font(Pango.FontDescription('DejaVu Sans Mono 13'))
window.add(term)
window.connect('destroy', Gtk.main_quit)
term.connect('child-exited', lambda *_: Gtk.main_quit())
window.show_all()
term.spawn_async(Vte.PtyFlags.DEFAULT, None, sys.argv[2:], None, GLib.SpawnFlags.DEFAULT,
                 None, None, -1, None, None, None)
Gtk.main()
