// BonnevieLabs™ Kit: the shared look for every feature.
// Rules: BonnevieLabs™ design preferences ("Claude Code mods" section), see docs/DESIGN.md.
//
// Rules in one breath: blend into Claude's own UI, one quiet line, 12-12.5px, label in
// primary text at weight 500, counts in muted grey, warm silver only on the active part,
// 2px hairline progress, no emoji, the b. mark at ~14px / 45% left of the label.

/** Host theme colours, so mods follow the app's light and dark mode. */
export const INK = 'text' as const
export const MUTED = 'inactive' as const
export const HAIRLINE = 'subtle' as const
/** Warm silver. Only on the active part: a progress fill, the current item. */
export const ACCENT = '#CFCAC2'
export const ACCENT_GLOW = 'rgba(207,202,194,.5)'
export const TRACK = 'rgba(128,128,128,.18)'

/** The grey b. mark (labs-splash/logo-mark-gray-160.png at 40px). Never redraw it. */
export const MARK_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAoCAYAAACM/rhtAAAAAXNSR0IArs4c6QAAAERlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAKKADAAQAAAABAAAAKAAAAAB65masAAAJw0lEQVRYCd1Ye4xcVRk/577mtTszu9PZLS22lHQVKqJNaispNhJTSAPBtJLS2AhBfBUkCH/4/MM/+MdoNIIN+CCBREyjpLGkxhhYRNFYTW2hW4upgVbZdtvO49553jv3dY6/727vdDrOvqokxpPsnjPnfOf7fuc73+tcxv7HG/9v4CuX5XAmw3It300mEozpQrhOKlUvcN74T/lfEUApZabe6mzy/HCrorAPCsnXKFzmpWSAx5nCmQuahmTsHwpXDjOuvMyC9qFCobBkwEsCWCq1lmuGcq+Q4h7G+boE1AUgs0riHNAutXieY97zPFo4qSj8p8KTzxQK6TOXKOcf9fKckxLCNKtuf0Zy/hXdMFaFQcBUVWWhEMz3vBrA/hPwzqiaUgcTGQYiJ6VYCXCrNU0bjWhDwTRNZa7nznCmftssTT81MTHhzin04sKCAGcsa7WhJPbqmn5HGAYQojHXdRtQ168VVdmvBPzP+XxyBmD8XmF0qHNWZ4Whyw1MsO1Q9e2GYYwEOBzx8P1gMmTenrFc7s3efUsal9rt9ZW6fbJh+9JqdiTGnWrD+WGz6V6/JEYgLtU7a6t1+/FKzbaJV73tS7PhnDYb9ual8ororba3HpvP1FoumHmyWndOlCxnyxUx69mEw26u1tqvxYeGjHKp0bi5h+Sy4cArNh1nlXDDSVXTJxS4KezsJTfk96fSnGs+T0UcEpx7zbC5bFn67GUcF/HjXLNZ1IX6tK7rd4owZEKIt3WubM1mk39fcDtsRy+ZjV/RCUlzuJLJalVmyYNLVutC2Ww5pWrTxrpTsVrPLshwDgLISZs1+xckg/7KVuvVmRmZ7idX+ieqDfuziURyW4CT+b7/N+nLTxYKvKENq4YUIs0VJQkHSTH0EGL071/sbziVrfLU/Z7vHYEGWTKZ/LCRtr/Yv/8ygO12+yoZyq+Hs2rvIFTsKRYz5+JNYCowF8U+gKXpi0Ewplhan8txE4H9cyIUTSiDNj9aq3Wu7eVyGUDbY59OJBNXURiQYfhMcWT4d73E78S4mM8cQTzdSzIR+Au+DB7oldMFSPkU2rmHgi/iXE0o4Xd6Cd/JcSbB90LmhSAI6U52NRqNZbG8LkBp2DfjFGtVeC3aL8fz+bdiosX0pilz1aa77nylvum82byh0ZCFxewjmkwmg+zCn6eMoxv6yo7gH433dgHCum6F2zOK9LCL52OCuXqKT7BJr9xur7Bane8x1Tka+v4RTB9SOP+LF9rHzKazz7KcW+bi0TuPNLnf9z1BIBXJb4vXIoDwRsjjG9CzIAwqLGCHY4K5eqQq8pAbmCsmkQYfxvha3E8ScZPDixLw9JWaqu0SinypYrWfmJ6Ws/FzDoaN0D0GZzlLHg1e64FFJ9IIIDJ8HkyviSY4f+uVV9IlGs/XgsAnDW5QVPV6eD+NycgZ8m00pkjgOA5DryZTqYdSQ+2nIFSdi+fqfN7iCjtJfCSTV1cqdpFoZ6+47o5gMUuLiHNndu7ksNaFG4EgrVO2wfh1FBMHYCKTmLMILDVat+02bMu416zb983PlU9HGBjPKklthGgjgIriGdAsHZ1JIalkWlQje8FVlrHn7mX5zMbRbHo7+q1M1TfCBA6SNqkRSDpMGIovVavV7FzMYV41Yohr1j23E2WVCGDLA7KLDcwWFXzppNBcyCV/YKww/HP87pZbY7nkmyywdyNsHDX0WZAUiFVNnWBa4qZYVn9P6umfiwCmNR0QJaxeMoSZoX6iQb8psALA61O51IFB68VisQll/AA1Y3d5VqN8Y3eib6Aoao4CIcwswDgqZuMrrgNbk3QXCrkSSuxqtI9H9ycBBIC/3sI5xaWBzTD0Yyj3BWk7bkEoro7H/T1uZAVhAHVLSyoWrUcAh4eHLSxOE3pkk7XNZnMRQZaEiu619guj3xBG4LvXRtbDUWkPppVD8IP3UK4HjJnGhQtloosA4oQh5o+SkwDouCeUDwxi0jsnRIjXm/Ku3rn+MeLaSjiSFps1aVJRtUo/Hf1Gpf5eLK/G9RKqqTVr1nRoPgIYDRQ+ScUj7ASq4dtpbr42W33wmyrzlP+hCHYjTnbZREGY86nuRO9Ayo9BNqoUhC2pTsZLXYC6kvot7OUsQgGFmh2lVmt5TDSoJ2GqpmURO56kdNdPU7Hsh6Dhuzx39uGmwlk6rltVAvkqTKjYa+e1Wm0Eddwu4tnpdKpMyBdjfl2A2SyvcpX/jJ6GKLmWqyHfExPN1ZNwCP4I89nvK/X2YxfM+u6S2XwQqe2gZOIJyiLx9epGgsxnv+DhV5liTFVr9n7Lknni7UvtvoRhrInyMOcv9L6bL7kXCOt4eaEeOwwXz+M0tUDILctHh44TE3qnBE5wHHaUpZNSI0+mAEyMdcQ7MnCyM1qnx3oMLplM4bf7GhB+S+V8nxASFUyK2W1nJ4LbH5nOjqDAGMd8W5Vi88jI0LFIAP51NUgTOQRYRJjHNVQ1EJ4HsychJBMT9/YRkFC8gfUIrePYdD1R/kVtF4Ej4CilcIjguJHK3M2V8BjAe6lUCnQdpFOlxlS5F0XFOFVSYPXjXnAk7zIN0gQEDlVq7ZexYSNHgvYD/yfHj6Y+9b5NzrjoiDcTCSNJGkqmEgDkPoKUZmmq+g1cX3RFxIMaaRZ5uaQq6nMa97+JUBaFDdjmjlTauMPp+L+Bqj+E+u9B0jTS3Ak9m96S4/QMuNT+DSAtmWbrRqEqkzDyIhk3QD6ryfSjLmtvQK0WlU0cZZtmqFP5ZPIUKuACU9Obg9Bf5wV+ztD0puTyJGqXPy1LD36W4hX3XSjhETos8NURILcVsulDl6AtMCqZ7W1mo9PA6z/6CoCH+ySKz2sW2LbgMj2K8IXiYPQxALyrTceGw3x8wY2DCMpm/XYALNPXBfrDoFyptb58hjS2xHbasvL49PEwvH2GwFlNl75W1GtN+675WA284t4N5Vp7A5zlR6jn1kcVCQzf9bzT8Lp9sOADuJYTcBi7d088np6eTg2Njl4XeOxOXOEndM14N2UgcgjwOoHXxefHRlN/iOkH9QsCpE0Ur6TqfA22sgfMh2ZDC33l6gTI3qdgq28grb2NwA0Dx9dDIUfgYKvgldfBASbwKNfjPQg/Dh4FT+tK+FjsOIOAxXOLAhgTm63WjUyoX4Bh70BawjXT84Nin0JpHD9nP2JSQUmeSY97CkfUENRrXFFfQJz7fh5v4WhyEf+WBDDmZ5rOKtQkt0FZtwom3o/qYzlAD1PcowZtSbydWkB8Htqd4ogIfsheHM8nT8U8FttfEcBe5qVSacjIZscCVxRVZTYEha5na1qi4nmN0tjYGID+H7d/AVrYRSuqr0tCAAAAAElFTkSuQmCC'

/** SVG source for the mark at a given size, 45% opacity. Use with <Svg source=... alt="b." />. */
export function markSvg(size = 14, opacity = 0.45): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}" viewBox="0 0 40 40"><image href="${MARK_PNG}" xlink:href="${MARK_PNG}" width="40" height="40" opacity="${opacity}"/></svg>`
}

/** A 2px hairline progress track with a silver fill, as SVG. frac in [0,1]. */
export function hairlineSvg(width: number, frac: number): string {
  const w = Math.max(0, Math.min(1, frac)) * width
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="2" viewBox="0 0 ${width} 2"><rect width="${width}" height="2" rx="1" fill="${TRACK}"/><rect width="${w.toFixed(1)}" height="2" rx="1" fill="${ACCENT}"/></svg>`
}

/** Terminal fallback for a hairline: thin box-drawing line, silver fill, grey rest. */
export function hairlineText(cells: number, frac: number): [string, string] {
  const on = Math.round(Math.max(0, Math.min(1, frac)) * cells)
  return ['─'.repeat(on), '─'.repeat(Math.max(0, cells - on))]
}

// Glass (2026-12-08: "lets experiment w/ the liquid glass soft corners design").
// Pane is painted Claude's warm dark; sections are translucent cards with a round border
// and a faint light edge. No blur is available to mods, so this is glass-look.
export const PANE_BG = '#1F1E1D'
export const GLASS_BG = 'rgba(255,255,255,0.06)'
export const GLASS_EDGE = 'rgba(255,255,255,0.14)'
