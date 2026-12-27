# osu-resources icons

Copied unchanged from [ppy/osu-resources](https://github.com/ppy/osu-resources)
(`osu.Game.Resources/Textures/Icons/Mods` and `.../Icons/BeatmapDetails`),
© ppy Pty Ltd, licensed under
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).

Used by the score card (js/score-card.js), which recolours them in CSS.
Non-commercial use only; the credit is shown on the site's 資源 page.
The licence does not cover the "osu!" or "ppy" branding.

## skin-legacy/

osu!stable's default osu!catch and osu!taiko images (fruit, droplet,
bananas, catcher; notes, drum, lane, mascot frames; score digits; the
health bar: scorebar-bg, scorebar-colour, scorebar-marker; the break signs:
section-pass, section-fail; catch's hit lighting: scoreboard-explosion-1,
scoreboard-explosion-2; mania's lights: mania-stage-light, lightingN,
lightingL-0 to -5; the spinner's rpm box: spinner-rpm; the slider ball: sliderb0 to 9,
sliderb-nd, sliderb-spec),
copied unchanged from `osu.Game.Resources/Skins/Legacy` in the same
repository, same licence (CC BY-NC 4.0, © ppy Pty Ltd). The replay player
(js/replay/skin.js) uses them for any image a visitor's skin doesn't
have, as the game does (and the whole set when a visitor has no skin).

## samples/

osu!'s default hit sounds and gameplay sounds (hitnormal, whistle, finish,
clap, slider ticks, slides and whistles, spinnerspin, spinnerbonus,
combobreak, sectionpass, sectionfail; taiko's drum sounds; catch-banana,
played for caught bananas), copied
unchanged from `osu.Game.Resources/Skins/Legacy` and `.../Samples/Gameplay`
in the same repository, same licence (CC BY-NC 4.0, © ppy Pty Ltd). The
replay player (js/replay/sounds.js) plays them for any sound the beatmap
and the visitor's skin don't have.

## intro.mp3

The opening animation's sound (js/site-intro.js), 4.1 s. **Changed**: a mix
of samples/ above (normal-hitnormal, taiko-normal-hitnormal, soft-hitnormal,
drum-hitnormal, normal-hitfinish, spinnerbonus, soft-slidertick), each moved
to a beat and turned down, plus a soft chord made for this site, encoded as
MP3. Same licence (CC BY-NC 4.0, © ppy Pty Ltd for the samples).

## mods-stable/

osu!stable's default mod icons (selection-mod-*.png, 68 × 66, the size the
game draws them in its 768-high screen), copied unchanged from
[ppy/osu-wiki](https://github.com/ppy/osu-wiki) (`wiki/Skinning/Interface/img/`),
© ppy Pty Ltd, licensed under
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) (the wiki's
licence). The replay player's game view (js/replay/player.js) shows them for
any mod whose icon the visitor's skin doesn't have, as the game does.

`mods-stable/hd/`: **changed**: the same icons enlarged three times with their edges
sharpened (scripts/mod-icons-hd.py), for the custom HUD, where they are shown larger.
Same licence.
