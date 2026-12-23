# Logo and wordmark library (`public/logos`)

Every file is sourced artwork from Wikimedia (en.wikipedia.org / commons.wikimedia.org), cleaned and rasterized, never redrawn:
Exceptions, named in the columns below: a few wordmarks cut from product photos of the jerseys, and marks supplied by the owner of the site.
SVG originals are rendered with resvg (straight alpha, no matte), trimmed to the artwork bounds, edge pixels are colour-bled from the nearest
solid pixel (no dark/white halos, checked on dark and light backgrounds) and saved as PNG (long side ~1024 px).
Where upload.wikimedia.org rate-limited the download of the original SVG, the MediaWiki-rendered PNG of the same SVG (`thumb.php`) was used (column "render").
Stacked wordmarks (e.g. CINCINNATI / BENGALS) are also provided split into `_word_city` and `_word_name` lines (cropped from the same artwork).
The app loads `public/logos/<KEY>.png`; `KEY@#hex` tints a mark one colour at runtime (use it on one-colour wordmarks).
The Super Bowl logos (`SB_<id>.webp`, from superbowl_logos.py) are saved as WebP, with small pictures for the interface in `public/thumbs/sb`. So is the Thanksgiving patch (`TG_patch.webp`), a picture supplied by the project owner.

## Licensing

- `Public domain [trademarked]` = Commons/Wikipedia tag PD-textlogo (below the threshold of originality). The marks remain trademarks of the NFL and its clubs.
- `Fair use (non-free)` = the logo is hosted on en.wikipedia under a non-free-use rationale (not freely licensed). Used here for a non-commercial, educational uniform viewer.
- `CC BY-SA 4.0` / `CC0` = freely licensed files (attribution/share-alike applies for BY-SA).
- Marks cut from the Commons NFL uniform sheets are labelled `cut from uniform sheet` (or `recut from full-size uniform sheet`). The sheets are CC BY 4.0 or CC BY-SA 4.0 (credit the sheet's Commons page; an earlier version of this file called them CC0), and the marks on them remain trademarks.

## Files

| file | team | mark | worn on | size | render | source | license | main colours |
|---|---|---|---|---|---|---|---|---|
| `BUF.png` | Bills | primary logo | helmet; sleeve (Nickel City alt); pants hip | 1024x683 | svg | en:File:Buffalo_Bills_logo.svg | Fair use (non-free) | #0C3C84 #CC0C3C #FCFCFC |
| `BUF_charge.png` | Bills | buffalo horn and streak, "The Charge" | helmet ("The Charge", new 2026) | 1536x898 | traced from uniform sheet, shaped for the helmet shell (research/trace_helmet_marks.py) |  | CC BY 4.0 or CC BY-SA 4.0 (uniform sheet, see its Commons page); mark itself trademarked | #FFFFFF #C60C30 |
| `BUF_city.png` | Bills | Cold Front chest wordmark | chest | 1000x176 | cut from photo, flat colour, letters set level |  | Fair use (non-free) | #0531A0 |
| `BUF_classic.png` | Bills | classic standing buffalo (1962-73) | red throwback helmet | 1024x753 | thumb.php | commons:File:Buffalo_Bills_classic_logo.svg | Public domain | #CC0C3C |
| `BUF_word.png` | Bills | BILLS wordmark | chest above number (home/road) | 1023x263 | svg | commons:File:Buffalo_Bills_wordmark.svg | Public domain [trademarked] | #0C3C84 |
| `MIA.png` | Dolphins | primary logo | helmet; sleeve | 1017x803 | svg | en:File:Miami_Dolphins_logo.svg | Fair use (non-free) | #FCFCFC #0C849C #FC540C |
| `MIA_tb.png` | Dolphins | 1966 throwback dolphin in sunburst | throwback helmet | 118x140 | cut from uniform sheet | commons:File:Miami_Dolphins_Uniforms_2025.png | CC BY-SA 4.0 (uniform sheet); mark itself trademarked | #FCFCFC #0C6C84 #E46C24 |
| `MIA_word.png` | Dolphins | MIAMI over "Dolphins" script | chest ("Dolphins" script), collar (MIAMI) | 1017x273 | svg | commons:File:Miami_Dolphins_wordmark.svg | Public domain [trademarked] | #0C9C9C #FC540C |
| `MIA_word_city.png` | Dolphins | city line of the MIA wordmark | chest ("Dolphins" script), collar (MIAMI) | 421x63 | svg | commons:File:Miami_Dolphins_wordmark.svg | Public domain [trademarked] | #FC540C |
| `MIA_word_name.png` | Dolphins | name line of the MIA wordmark | chest ("Dolphins" script), collar (MIAMI) | 1017x198 | svg | commons:File:Miami_Dolphins_wordmark.svg | Public domain [trademarked] | #0C9C9C |
| `NE.png` | Patriots | primary logo | helmet (Flying Elvis); sleeve | 1014x490 | svg | en:File:New_England_Patriots_logo.svg | Fair use (non-free) | #0C243C #FCFCFC #CC0C3C #B4B4B4 |
| `NE_mono.png` | Patriots | Nor'easter NE monogram | sleeves (Rivalries) | 900x675 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #FFFFFF #B8BFBE #1F2A42 |
| `NE_ne.png` | Patriots | NE (with star) monogram | Rivalries 'Nor'easter' sleeves | 496x362 | raster | commons:File:New_England_Patriots_NE_logo.png | Public domain [trademarked] | #0C243C |
| `NE_pat.png` | Patriots | Pat Patriot (1961-92) | throwback helmet; sleeves of the red throwback | 1024x1024 | svg | en:File:New_England_Patriots_logo_old.svg | Fair use (non-free) | #243C84 #FCFCFC #E4243C |
| `NE_word.png` | Patriots | PATRIOTS wordmark | chest, collar | 1014x236 | thumb.php | commons:File:New_England_Patriots_wordmark.svg | Public domain [trademarked] | #0C243C |
| `NYJ.png` | Jets | primary logo | helmet (via NYJ_word); chest (Rivalries) | 1024x612 | svg | commons:File:New_York_Jets_2024.svg | Public domain [trademarked] | #0C543C #FCFCFC |
| `NYJ_1978.png` | Jets | JETS wordmark with swoosh (1978-97) | throwback helmet / chest | 1024x311 | thumb.php | commons:File:New_York_Jets_logo_(1978%E2%80%931997).svg | Public domain [trademarked] | #3C6C54 |
| `NYJ_classic.png` | Jets | classic JETS oval | throwback helmet | 310x174 | cut from uniform sheet | commons:File:New_York_Jets_Uniforms_(2026).png | CC BY 4.0 (uniform sheet); mark itself trademarked | #246C3C #FCFCFC |
| `NYJ_plane.png` | Jets | Gotham diamond-plate JETS oval | Rivalries chest | 185x111 | cut from uniform sheet | commons:File:New_York_Jets_Uniforms_(2026).png | CC BY 4.0 (uniform sheet); mark itself trademarked | #242424 #CCCCCC |
| `NYJ_word.png` | Jets | JETS italic wordmark with swoosh tail (2024) | helmet; chest (Rivalries) | 1024x322 | thumb.php | commons:File:New_York_Jets_2024_(wordmark).svg | Public domain [trademarked] | #0C543C |
| `NYJ_word_plain.png` | Jets | JETS italic wordmark, plain | alt helmet / chest | 1024x194 | thumb.php | commons:File:New_York_Jets_wordmark.svg | Public domain [trademarked] | #0C543C |
| `BAL.png` | Ravens | primary logo | helmet; sleeve (shield patch) | 996x482 | svg | en:File:Baltimore_Ravens_logo.svg | Fair use (non-free) | #0C0C0C #FCFCFC #240C54 #9C6C0C |
| `BAL_dark.png` | Ravens | Darkness raven head | Darkness helmet | 231x292 | cut from uniform sheet | commons:File:Baltimore_Ravens_Uniforms_(2026).png | see sheet page (unverified) (uniform sheet); mark itself trademarked | #0C0C0C #545454 |
| `BAL_left.png` | Ravens | primary logo, left-hand version: mirrored, with the B reading correctly | left side of the black helmet | 996x482 | derived from BAL.png by research/left_marks.py | en:File:Baltimore_Ravens_logo.svg | Fair use (non-free) | #0C0C0C #FCFCFC #240C54 #9C6C0C |
| `BAL_purple.png` | Ravens | primary logo without the white border | right side of the Purple Rising helmet | 996x482 | derived from BAL.png by research/left_marks.py | en:File:Baltimore_Ravens_logo.svg | Fair use (non-free) | #0C0C0C #FCFCFC #240C54 #9C6C0C |
| `BAL_purple_left.png` | Ravens | left-hand version without the white border | left side of the Purple Rising helmet | 996x482 | derived from BAL.png by research/left_marks.py | en:File:Baltimore_Ravens_logo.svg | Fair use (non-free) | #0C0C0C #FCFCFC #240C54 #9C6C0C |
| `BAL_word.png` | Ravens | BALTIMORE / RAVENS wordmark | chest above number, collar | 1012x199 | svg | commons:File:Baltimore_Ravens_wordmark.svg | Public domain [trademarked] | #0C0C0C #6C540C |
| `BAL_word_city.png` | Ravens | city line of the BAL wordmark | chest above number, collar | 616x32 | svg | commons:File:Baltimore_Ravens_wordmark.svg | Public domain [trademarked] | #0C0C0C |
| `BAL_word_name.png` | Ravens | name line of the BAL wordmark | chest above number, collar | 1012x142 | svg | commons:File:Baltimore_Ravens_wordmark.svg | Public domain [trademarked] | #0C0C0C #6C540C |
| `CIN.png` | Bengals | primary logo | helmet (B logo, Bengals wear tiger stripes instead); sleeve | 1024x719 | svg | commons:File:Cincinnati_Bengals_logo.svg | Public domain [trademarked] | #FC540C #0C0C0C #FCFCFC |
| `CIN_word.png` | Bengals | CINCINNATI / BENGALS wordmark | chest above number | 1023x170 | thumb.php | commons:File:Cincinnati_Bengals_wordmark.svg | Public domain [trademarked] | #0C0C0C #FC5424 |
| `CIN_word_city.png` | Bengals | city line of the CIN wordmark | chest above number | 618x42 | thumb.php | commons:File:Cincinnati_Bengals_wordmark.svg | Public domain [trademarked] | #FC5424 |
| `CIN_word_name.png` | Bengals | name line of the CIN wordmark | chest above number | 1023x92 | thumb.php | commons:File:Cincinnati_Bengals_wordmark.svg | Public domain [trademarked] | #0C0C0C |
| `CLE.png` | Browns | primary logo | helmet logo (orange helmet mark); sleeve | 1023x778 | svg | en:File:Cleveland_Browns_logo.svg | Fair use (non-free) | #FC3C0C #FCFCFC #3C240C |
| `CLE_elf.png` | Browns | Brownie the Elf | throwback sleeve / alternate | 147x168 | raster | en:File:Brownie_Elf_logo.png | Fair use (non-free) | #3C2424 #E45424 |
| `CLE_word.png` | Browns | CLEVELAND / BROWNS wordmark | chest above number | 1003x457 | svg | commons:File:Cleveland_Browns_wordmark.svg | Public domain [trademarked] | #FC3C0C |
| `CLE_word_city.png` | Browns | city line of the CLE wordmark | chest above number | 1003x192 | svg | commons:File:Cleveland_Browns_wordmark.svg | Public domain [trademarked] | #FC3C0C |
| `CLE_word_name.png` | Browns | name line of the CLE wordmark | chest above number | 1003x247 | svg | commons:File:Cleveland_Browns_wordmark.svg | Public domain [trademarked] | #FC3C0C |
| `PIT.png` | Steelers | primary logo | helmet (steelmark inside ring); chest/sleeve | 999x998 | svg | commons:File:Pittsburgh_Steelers_logo.svg | Public domain [trademarked] | #FCFCFC #9CB4B4 |
| `PIT_crest.png` | Steelers | 1933 crest | 1933 throwback chest | 108x123 | cut from uniform sheet | commons:File:Pittsburgh_Steelers_Uniforms_2025.png | CC BY-SA 4.0 (uniform sheet); mark itself trademarked | #E4E4E4 #24240C #846C24 #848484 |
| `PIT_word.png` | Steelers | Steelers bold wordmark | not worn on the 2026 jersey; helmet/sleeve alt use | 984x273 | thumb.php | commons:File:Pittsburgh_Steelers_Script.svg | Public domain [trademarked] | #0C0C0C |
| `HOU.png` | Texans | primary logo | helmet; sleeve; pants hip | 1024x934 | svg | en:File:Houston_Texans_logo.svg | Fair use (non-free) | #0C0C24 #FCFCFC #E40C24 |
| `HOU_25.png` | Texans | 25th season logo | chest patch (2026) | 649x532 | cut out of the announcement image | https://content.sportslogos.net/news/2026/03/houston-texans-25th-season-commemorative-logo-2026.jpg | Fair use (non-free) | #0C0C24 #F00028 #FCFCFC |
| `HOU_H.png` | Texans | Rivalries old-English H with a star | helmet sides and back of the collar (Rivalries) | 876x900 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #FDFDFD #B3B8BD #E01B2C #1C80C2 |
| `HOU_city26.png` | Texans | HOUSTON chest wordmark | chest | 1000x100 | cut from photo, flat colour, letters set level |  | Fair use (non-free) | #EB0028 |
| `HOU_htown.png` | Texans | H-TOWN chest wordmark | chest | 1000x123 | cut from photo, flat colour, letters set level |  | Fair use (non-free) | #0A79CF |
| `HOU_name26.png` | Texans | TEXANS chest wordmark | chest | 1000x124 | cut from photo, flat colour, letters set level |  | Fair use (non-free) | #EB0028 |
| `HOU_word.png` | Texans | HOUSTON / TEXANS wordmark | chest above number | 1013x155 | thumb.php | commons:File:Houston_Texans_wordmark.svg | Public domain [trademarked] | #0C2424 #B4243C |
| `HOU_word_city.png` | Texans | city line of the HOU wordmark | chest above number | 479x36 | thumb.php | commons:File:Houston_Texans_wordmark.svg | Public domain [trademarked] | #B4243C |
| `HOU_word_name.png` | Texans | name line of the HOU wordmark | chest above number | 1013x97 | thumb.php | commons:File:Houston_Texans_wordmark.svg | Public domain [trademarked] | #0C2424 |
| `IND.png` | Colts | primary logo | helmet; sleeve | 1007x1059 | svg | commons:File:Indianapolis_Colts_logo.svg | Public domain [trademarked] | #0C3C6C #FCFCFC |
| `IND_word.png` | Colts | COLTS wordmark (current) | chest / back collar | 1003x249 | thumb.php | commons:File:Indianapolis_Colts_new_wordmark.svg | Public domain [trademarked] | #0C3C6C |
| `JAX.png` | Jaguars | primary logo | helmet; chest; sleeve | 1014x759 | svg | en:File:Jacksonville_Jaguars_logo.svg | Fair use (non-free) | #0C0C0C #FCFCFC #9C8424 #E49C24 |
| `JAX_prowl.png` | Jaguars | prowling jaguar, whole body | sleeves (Prowler throwback) | 1400x526 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #0C0C0E #D2AF58 #E3E5E9 #AD904A |
| `JAX_script.png` | Jaguars | Rivalries chest script | chest | 1000x302 | cut from photo, flat colour, letters set level |  | Fair use (non-free) | #101820 |
| `JAX_tb.png` | Jaguars | 1995 Prowler jaguar | throwback helmet / sleeve | 291x236 | cut from uniform sheet | commons:File:Jacksonville_Jaguars_Uniforms_(2026).png | CC BY 4.0 (uniform sheet); mark itself trademarked | #CC9C3C #0C0C0C #FCFCFC #0C6C84 |
| `JAX_word.png` | Jaguars | JACKSONVILLE / JAGUARS wordmark | chest above number | 1023x345 | svg | commons:File:Jacksonville_Jaguars_wordmark.svg | Public domain [trademarked] | #0C0C0C #9C8424 |
| `JAX_word_city.png` | Jaguars | city line of the JAX wordmark | chest above number | 782x76 | svg | commons:File:Jacksonville_Jaguars_wordmark.svg | Public domain [trademarked] | #9C8424 |
| `JAX_word_name.png` | Jaguars | name line of the JAX wordmark | chest above number | 1023x228 | svg | commons:File:Jacksonville_Jaguars_wordmark.svg | Public domain [trademarked] | #0C0C0C |
| `TEN.png` | Titans | primary logo | helmet; sleeve | 1024x1024 | svg | en:File:Tennessee_Titans_Logo_2026.svg | Fair use (non-free) | #3C9CCC #FCFCFC #CC0C0C |
| `TEN_city26.png` | Titans | TENNESSEE chest wordmark | chest | 1000x76 | cut from photo, flat colour, letters set level |  | Fair use (non-free) | #2F6DB5 |
| `TEN_music.png` | Titans | Music City chest script | chest | 1000x218 | cut from photo, flat colour, letters set level |  | Fair use (non-free) | #FFFFFF |
| `TEN_name26.png` | Titans | TITANS chest wordmark | chest | 1000x155 | cut from photo, flat colour, letters set level |  | Fair use (non-free) | #FFFFFF |
| `TEN_word.png` | Titans | TENNESSEE / TITANS wordmark | chest above number | 1015x367 | svg | commons:File:Tennessee_Titans_wordmark.svg | Public domain [trademarked] | #0C243C #549CE4 #245484 #3C6CB4 |
| `DEN.png` | Broncos | primary logo | helmet; sleeve | 1013x594 | svg | en:File:Denver_Broncos_logo.svg | Fair use (non-free) | #FCFCFC #0C243C #FC540C |
| `DEN_tb.png` | Broncos | classic D with bucking horse | throwback helmet / sleeve | 129x133 | recut from full-size uniform sheet | commons:File:Denver_Broncos_Uniforms_2024-Present.png | CC BY-SA 4.0 (uniform sheet); mark itself trademarked | #FC540C #FCFCFC |
| `DEN_word.png` | Broncos | BRONCOS / DENVER wordmark | chest above number | 1024x177 | thumb.php | commons:File:Denver_Broncos_wordmark.svg | Public domain [trademarked] | #0C243C |
| `DEN_word_city.png` | Broncos | city line of the DEN wordmark | chest above number | 430x29 | thumb.php | commons:File:Denver_Broncos_wordmark.svg | Public domain [trademarked] | #FC540C |
| `DEN_word_name.png` | Broncos | name line of the DEN wordmark | chest above number | 1024x117 | thumb.php | commons:File:Denver_Broncos_wordmark.svg | Public domain [trademarked] | #0C243C |
| `KC.png` | Chiefs | primary logo | helmet; sleeve | 1012x640 | svg | commons:File:Kansas_City_Chiefs_logo.svg | Public domain [trademarked] | #FCFCFC #0C0C0C #E4243C |
| `KC_LH.png` | Chiefs | Lamar Hunt memorial patch | jersey chest (Home, Road) | 636x636 | raster |  | Licensed by the project owner (user-supplied artwork, 2026-10-08) | #A71930 #F2E3B6 #0033A0 |
| `KC_kc.png` | Chiefs | KC monogram | sleeve / alternate | 944x608 | svg | commons:File:Kansas_City_Chiefs_KC_logo.svg | Public domain [trademarked] | #B40C3C #0C0C0C |
| `KC_word.png` | Chiefs | CHIEFS wordmark | chest above number | 1017x223 | svg | commons:File:Kansas_City_Chiefs_wordmark.svg | Public domain [trademarked] | #E4243C |
| `LV.png` | Raiders | primary logo | helmet; sleeve | 1020x1083 | svg | en:File:Las_Vegas_Raiders_logo.svg | Fair use (non-free) | #0C0C0C #FCFCFC #CCCCCC |
| `LV_word.png` | Raiders | RAIDERS wordmark | chest above number | 1024x191 | thumb.php | commons:File:Las_Vegas_Raiders_wordmark.svg | Public domain [trademarked] | #0C0C0C |
| `LAC.png` | Chargers | primary logo | helmet (bolt); sleeve | 1013x448 | svg | commons:File:Los_Angeles_Chargers_logo.svg | Public domain [trademarked] | #FCCC0C #0C84CC #FCFCFC |
| `LAC_classic.png` | Chargers | 1960 Los Angeles Chargers shield | throwback | 704x1008 | thumb.php | en:File:Los_Angeles_Charges_classic_mark.svg | Fair use (non-free) | #0C84CC #FCFCFC #FCCC0C |
| `LAC_word.png` | Chargers | LOS ANGELES / CHARGERS wordmark | chest above number | 1014x261 | thumb.php | commons:File:Los_Angeles_Chargers_wordmark.svg | Public domain [trademarked] | #0C0C3C |
| `LAC_word_city.png` | Chargers | city line of the LAC wordmark | chest above number | 813x47 | thumb.php | commons:File:Los_Angeles_Chargers_wordmark.svg | Public domain [trademarked] | #0C0C3C |
| `LAC_word_name.png` | Chargers | name line of the LAC wordmark | chest above number | 1014x195 | thumb.php | commons:File:Los_Angeles_Chargers_wordmark.svg | Public domain [trademarked] | #0C0C3C |
| `DAL.png` | Cowboys | primary logo | helmet; sleeve; pants | 1018x968 | svg | commons:File:Dallas_Cowboys.svg | Public domain [trademarked] | #0C243C #FCFCFC |
| `DAL_word.png` | Cowboys | COWBOYS wordmark | chest/sleeve (rare) | 1024x174 | thumb.php | commons:File:Cowboys_wordmark.svg | Public domain [trademarked] | #0C243C |
| `NYG.png` | Giants | primary logo | helmet; chest (ny); sleeve | 1014x787 | svg | commons:File:New_York_Giants_logo.svg | Public domain [trademarked] | #0C246C #B4243C |
| `NYG_white.png` | Giants | primary logo, white fill (blue fill of NYG.png recoloured white, red outline kept) | blue helmet decal | 1014x787 | svg | commons:File:New_York_Giants_logo.svg | Public domain [trademarked] | #FFFFFF #B4243C |
| `NYG_word.png` | Giants | GIANTS wordmark | chest above number (Giants wear it on the chest of alternates) | 1024x395 | thumb.php | commons:File:New_York_Giants_wordmark.svg | Public domain [trademarked] | #0C246C |
| `PHI.png` | Eagles | primary logo | helmet; sleeve | 1016x700 | svg | en:File:Philadelphia_Eagles_logo.svg | Fair use (non-free) | #FCFCFC #0C0C0C #9CB4B4 |
| `PHI_eagle.png` | Eagles | kelly green flying eagle with a football | sleeves (kelly green throwback) | 1200x776 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #FDFDFD #121212 #5E5E5E #A0A0A0 |
| `PHI_tb.png` | Eagles | Kelly-green throwback eagle | throwback sleeve | 147x164 | recut from full-size uniform sheet | commons:File:Philadelphia_Eagles_Uniforms_(2026).png | CC BY 4.0 (uniform sheet); mark itself trademarked | #FCFCFC #0C0C0C |
| `PHI_wing.png` | Eagles | eagle wing | helmet (midnight green, black) | 1536x564 | traced from uniform sheet, shaped for the helmet shell (research/trace_helmet_marks.py) | commons:File:Philadelphia_Eagles_Uniforms_(2026).png | CC BY 4.0 (uniform sheet); mark itself trademarked | #FFFFFF #B9C9D2 #161616 |
| `PHI_wing_kelly.png` | Eagles | eagle wing, Kelly green throwback | throwback helmet | 1536x485 | traced from uniform sheet, shaped for the helmet shell (research/trace_helmet_marks.py) | commons:File:Philadelphia_Eagles_Uniforms_(2026).png | CC BY 4.0 (uniform sheet); mark itself trademarked | #FFFFFF #C9CCCE |
| `PHI_word.png` | Eagles | EAGLES wordmark (2022-present) | chest above number | 1016x165 | thumb.php | commons:File:Philadelphia_Eagles_wordmark_(2022%E2%80%93present).svg | Public domain [trademarked] | #0C5454 |
| `PHI_word_wing.png` | Eagles | winged EAGLES wordmark | chest | 1010x333 | thumb.php | commons:File:Philadelphia_Eagles_wordmark.svg | Public domain [trademarked] | #FCFCFC #0C0C0C |
| `WAS.png` | Commanders | primary logo | helmet (W); sleeve | 1024x559 | svg | commons:File:Washington_Commanders_logo.svg | Public domain [trademarked] | #540C0C #FCB40C |
| `WAS_word.png` | Commanders | WASHINGTON / COMMANDERS wordmark | chest above number | 1015x319 | thumb.php | commons:File:Washington_Commanders_wordmark.svg | Public domain [trademarked] | #540C0C |
| `WAS_word_city.png` | Commanders | city line of the WAS wordmark | chest above number | 819x49 | thumb.php | commons:File:Washington_Commanders_wordmark.svg | Public domain [trademarked] | #540C0C |
| `WAS_word_name.png` | Commanders | name line of the WAS wordmark | chest above number | 1015x152 | thumb.php | commons:File:Washington_Commanders_wordmark.svg | Public domain [trademarked] | #540C0C |
| `CHI.png` | Bears | primary logo | helmet (C); sleeve | 1023x681 | svg | commons:File:Chicago_Bears_logo.svg | Public domain [trademarked] | #CC3C0C #FCFCFC #0C0C24 |
| `CHI_GHS.png` | Bears | GHS memorial patch | chest (Rivalries) | 900x530 | cut from product photo, flat colours |  | Fair use (non-free) | #E64100 #FFFFFF #0B162A |
| `CHI_bear.png` | Bears | Bear head | sleeve / alternate | 1024x1014 | thumb.php | en:File:Chicago_Bears_logo_primary.svg | Fair use (non-free) | #0C0C24 #E43C0C #FCFCFC |
| `CHI_word.png` | Bears | BEARS wordmark | chest above number | 1015x145 | thumb.php | commons:File:Chicago_Bears_wordmark.svg | Public domain [trademarked] | #E43C0C |
| `DET.png` | Lions | primary logo | helmet; sleeve | 1009x768 | svg | en:File:Detroit_Lions_logo.svg | Fair use (non-free) | #0C6CB4 #FCFCFC #B4B4B4 |
| `DET_city26.png` | Lions | DETROIT chest wordmark | chest | 1000x225 | cut from photo, flat colour, letters set level |  | Fair use (non-free) | #0076B6 |
| `DET_word.png` | Lions | LIONS wordmark | chest above number | 1014x268 | thumb.php | commons:File:Detroit_Lions_wordmark.svg | Public domain [trademarked] | #0C6CB4 |
| `GB.png` | Packers | primary logo | helmet (G); sleeve | 1013x666 | svg | commons:File:Green_Bay_Packers_logo.svg | Public domain [trademarked] | #FCFCFC #243C3C |
| `GB_mono.png` | Packers | GB monogram | chest (Rivalries) | 800x723 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #F2C744 |
| `GB_word.png` | Packers | PACKERS wordmark | chest above number | 1014x299 | thumb.php | commons:File:Green_Bay_Packers_wordmark.svg | Public domain [trademarked] | #243C3C |
| `MIN.png` | Vikings | primary logo | helmet (Viking head, horn variant on helmet); sleeve | 1008x1242 | svg | en:File:Minnesota_Vikings_logo.svg | Fair use (non-free) | #FCFCFC #FCCC24 #0C0C0C #542484 |
| `MIN_horn.png` | Vikings | horn | helmet (purple; recoloured for Winter Warrior) | 1536x671 | traced from uniform sheet, shaped for the helmet shell (research/trace_helmet_marks.py) |  | CC BY 4.0 or CC BY-SA 4.0 (uniform sheet, see its Commons page); mark itself trademarked | #FFFFFF #0E0E10 #FFC62F |
| `MIN_horn_classic.png` | Vikings | horn, throwback | Purple People Eater helmet | 1536x675 | traced from uniform sheet, shaped for the helmet shell (research/trace_helmet_marks.py) |  | CC BY 4.0 or CC BY-SA 4.0 (uniform sheet, see its Commons page); mark itself trademarked | #FFFFFF #FFC62F |
| `MIN_horn_riv.png` | Vikings | horn, Rivalries | Rivalries helmet | 1536x640 | traced from uniform sheet, shaped for the helmet shell (research/trace_helmet_marks.py) |  | CC BY 4.0 or CC BY-SA 4.0 (uniform sheet, see its Commons page); mark itself trademarked | #F6F2E6 #A6854A |
| `MIN_runes.png` | Vikings | SKOL in runes | front bumper of the Rivalries helmet | 1024x317 | set in Noto Sans Runic, stroke thickened, letters spaced as on the bumper | https://www.vikings.com/news/unveiling-new-rivalries-uniform-2026 | SIL Open Font License 1.1 (Noto Sans Runic, The Noto Project Authors) | #181818 |
| `MIN_word.png` | Vikings | VIKINGS wordmark | chest above number | 1023x331 | thumb.php | commons:File:Minnesota_Vikings_wordmark.svg | Public domain [trademarked] | #542484 #84546C #E4B43C #B48454 |
| `MIN_word_1982.png` | Vikings | VIKINGS wordmark (1982-2003) | throwback | 1014x200 | thumb.php | commons:File:Minnesota_Vikings_wordmark_(1982_-_2003).svg | Public domain [trademarked] | #3C0C6C |
| `MIN_word_riv.png` | Vikings | Rivalries wordmark | chest (Rivalries) | 1000x442 | cut from product photo, flat colours |  | Fair use (non-free) | #F1EAD8 |
| `ATL.png` | Falcons | primary logo | helmet; sleeve | 1016x964 | svg | en:File:Atlanta_Falcons_logo.svg | Fair use (non-free) | #0C0C0C #FCFCFC #9CB4B4 |
| `ATL_tb.png` | Falcons | 1966 black falcon (throwback) | throwback helmet / sleeve | 147x192 | recut from full-size uniform sheet | commons:File:Atlanta_Falcons_Uniforms_2026.png | CC BY-SA 4.0 (uniform sheet); mark itself trademarked | #242424 #FCFCFC |
| `ATL_word.png` | Falcons | ATLANTA / FALCONS wordmark | chest above number (2026 redesign) | 1003x211 | thumb.php | commons:File:Atlanta_Falcons_wordmark.svg | Public domain [trademarked] | #0C0C0C #B4243C |
| `ATL_word_city.png` | Falcons | city line of the ATL wordmark | chest above number (2026 redesign) | 556x57 | thumb.php | commons:File:Atlanta_Falcons_wordmark.svg | Public domain [trademarked] | #B4243C |
| `ATL_word_name.png` | Falcons | name line of the ATL wordmark | chest above number (2026 redesign) | 1003x111 | thumb.php | commons:File:Atlanta_Falcons_wordmark.svg | Public domain [trademarked] | #0C0C0C |
| `CAR.png` | Panthers | primary logo | helmet; sleeve | 1024x557 | svg | en:File:Carolina_Panthers_logo.svg | Fair use (non-free) | #0C0C0C #0C84CC |
| `CAR_word.png` | Panthers | CAROLINA / PANTHERS wordmark | chest above number | 1024x395 | thumb.php | commons:File:Carolina_Panthers_wordmark.svg | Public domain [trademarked] | #0C84CC |
| `CAR_word_city.png` | Panthers | city line of the CAR wordmark | chest above number | 871x185 | thumb.php | commons:File:Carolina_Panthers_wordmark.svg | Public domain [trademarked] | #0C84CC |
| `CAR_word_name.png` | Panthers | name line of the CAR wordmark | chest above number | 926x191 | thumb.php | commons:File:Carolina_Panthers_wordmark.svg | Public domain [trademarked] | #0C84CC |
| `NO.png` | Saints | primary logo | helmet (fleur-de-lis); sleeve; pants hip | 1017x1240 | svg | commons:File:New_Orleans_Saints_logo.svg | Public domain [trademarked] | #0C0C0C #CCB484 #FCFCFC |
| `NO_60.png` | Saints | 60, Est. 1967 patch | left chest of every jersey, 2026 | 737x1000 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #141414 #FDFDFD #DBC494 #C9AE7C |
| `NO_word.png` | Saints | SAINTS wordmark | chest above number | 1014x236 | thumb.php | commons:File:New_Orleans_Saints_wordmark.svg | Public domain [trademarked] | #0C0C0C |
| `TB.png` | Buccaneers | primary logo | helmet (flag); sleeve | 1017x905 | svg | en:File:Tampa_Bay_Buccaneers_logo.svg | Fair use (non-free) | #9C243C #0C0C0C #B4CCCC #FCFCFC |
| `TB_ship.png` | Buccaneers | pirate ship, black sails | sleeves (red and white jerseys) | 688x900 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #000000 #A71930 #B1BABF #FFFFFF |
| `TB_ship_red.png` | Buccaneers | pirate ship, red sails | sleeves (pewter jersey) | 674x900 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #C8281E #000000 #B1BABF #FFFFFF |
| `TB_tb.png` | Buccaneers | Bucco Bruce (1976-96) | throwback helmet | 285x303 | recut from full-size uniform sheet | commons:File:Tampa_Bay_Buccaneers_Uniforms_(2026).png | CC BY 4.0 (uniform sheet); mark itself trademarked | #CC0C24 #FC840C #FCFCFC |
| `TB_word.png` | Buccaneers | TAMPA BAY / BUCCANEERS wordmark | chest above number | 1024x283 | thumb.php | commons:File:Tampa_Bay_Buccaneers_wordmark.svg | Public domain [trademarked] | #B4243C #B4B4CC |
| `TB_word_name.png` | Buccaneers | (existing file, source not re-verified) |  | 1005x210 |  |  |  |  |
| `ARI.png` | Cardinals | primary logo | helmet; sleeve | 1015x913 | svg | en:File:Arizona_Cardinals_logo.svg | Fair use (non-free) | #9C243C #0C0C0C #FCB40C |
| `ARI_word.png` | Cardinals | ARIZONA / CARDINALS wordmark | chest above number | 1015x196 | thumb.php | commons:File:Arizona_Cardinals_wordmark.svg | Public domain [trademarked] | #9C243C |
| `ARI_word_city.png` | Cardinals | city line of the ARI wordmark | chest above number | 612x72 | thumb.php | commons:File:Arizona_Cardinals_wordmark.svg | Public domain [trademarked] | #9C243C |
| `ARI_word_name.png` | Cardinals | name line of the ARI wordmark | chest above number | 1015x96 | thumb.php | commons:File:Arizona_Cardinals_wordmark.svg | Public domain [trademarked] | #9C243C |
| `LAR.png` | Rams | primary logo | primary logo (LA monogram); sleeve / pants | 1024x735 | svg | en:File:LA_Rams_logo.svg | Fair use (non-free) | #FCCC0C #0C3C9C |
| `LAR_horn.png` | Rams | ram horn | helmet (tinted per helmet) | 1536x1158 | traced from uniform sheet, shaped for the helmet shell (research/trace_helmet_marks.py) |  | CC BY 4.0 or CC BY-SA 4.0 (uniform sheet, see its Commons page); mark itself trademarked | #FFD100 |
| `LAR_ram.png` | Rams | ram head (2000-16) | throwback | 1024x730 | thumb.php | en:File:NFL_Rams_logo.svg | Fair use (non-free) | #0C243C #B49C54 #FCFCFC |
| `LAR_word.png` | Rams | LOS ANGELES / Rams script wordmark | chest above number | 1014x416 | thumb.php | commons:File:Los_Angeles_Rams_wordmark.svg | Public domain [trademarked] | #0C243C #FCFCFC #3C546C |
| `LAR_word_alt.png` | Rams | LOS ANGELES / RAMS block wordmark | chest / sleeve | 1010x360 | thumb.php | commons:File:LA_Rams_wordmark.svg | Public domain [trademarked] | #0C3C9C |
| `SF.png` | 49ers | primary logo | helmet (SF oval); sleeve | 1024x605 | svg | commons:File:San_Francisco_49ers_logo.svg | Public domain [trademarked] | #B40C0C #0C0C0C #FCFCFC #B49C54 |
| `SF_80.png` | 49ers | 80 Years, Est. 1946 patch | left chest of every jersey, 2026 | 1100x913 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #F5F5F3 #151416 #A9925C #AD111F |
| `SF_faithful.png` | 49ers | Faithful chest script | chest | 1000x345 | cut from photo, flat colour, letters set level |  | Fair use (non-free) | #B3995D |
| `SF_word.png` | 49ers | 49ERS wordmark | chest above number | 1015x194 | thumb.php | commons:File:San_Francisco_49ers_wordmark.svg | Public domain [trademarked] | #B40C0C #0C0C0C #84543C |
| `SF_word_name26.png` | 49ers | 49ERS chest wordmark | chest | 1000x415 | cut from photo, flat colour, letters set level |  | Fair use (non-free) | #FFFFFF |
| `SEA.png` | Seahawks | primary logo | helmet; sleeve | 1024x453 | svg | en:File:Seattle_Seahawks_logo.svg | Fair use (non-free) | #0C243C #FCFCFC #9CB4B4 |
| `SEA_90.png` | Seahawks | 1983-2001 hawk with its white line | sleeves (90s throwback) | 900x498 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #102F82 #398245 #FFFFFF |
| `SEA_90_helmet.png` | Seahawks | 1983-2001 hawk | helmet (90s throwback) | 900x468 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #102F82 #398245 #FFFFFF |
| `SEA_word.png` | Seahawks | SEATTLE / SEAHAWKS wordmark | chest above number | 1015x156 | thumb.php | commons:File:Seattle_Seahawks_wordmark.svg | Public domain [trademarked] | #0C243C #9CB4B4 |
| `SEA_word_city.png` | Seahawks | city line of the SEA wordmark | chest above number | 638x43 | thumb.php | commons:File:Seattle_Seahawks_wordmark.svg | Public domain [trademarked] | #B4B4B4 |
| `SEA_word_name.png` | Seahawks | name line of the SEA wordmark | chest above number | 1015x108 | thumb.php | commons:File:Seattle_Seahawks_wordmark.svg | Public domain [trademarked] | #0C243C |
| `NFL_shield.png` | NFL / Nike | NFL shield (2008-present) | jersey V-neck collar, pants/sleeve | 1019x1405 | svg | en:File:National_Football_League_logo.svg | CC-BY-4.0 [design|trademarked] | #FCFCFC #0C3C6C #CC0C0C |
| `SB_50.webp` | Super Bowl | Super Bowl 50 logo | chest patch (moulded chrome) | 1000x909 | svg | en:File:Super_Bowl_50_Logo.svg | Fair use (non-free) | #E4E4E4 #0C0C0C #CCCCCC |
| `SB_I.webp` | Super Bowl | Super Bowl I logo | not worn as a patch | 1000x329 | svg | commons:File:Super_Bowl_I_Logo.svg | Public domain [trademarked] | #0C0C24 #FCFCFC #0C2424 |
| `SB_II.webp` | Super Bowl | Super Bowl II logo | not worn as a patch | 1000x126 | thumb.php | commons:File:Super_Bowl_II.svg | Public domain [trademarked] | #E42424 #0C549C #CC2424 |
| `SB_III.webp` | Super Bowl | Super Bowl III logo | not worn as a patch | 1000x584 | thumb.php | commons:File:Super_Bowl_III_logo.svg | Public domain [trademarked] | #0C5484 #E42424 #FCFCFC |
| `SB_IV.webp` | Super Bowl | Super Bowl IV logo | not worn as a patch | 1000x366 | thumb.php | commons:File:Super_Bowl_IV_Logo.svg | Public domain [trademarked] | #9C840C #FCFCFC #B4840C |
| `SB_IX.webp` | Super Bowl | Super Bowl IX logo | not worn as a patch | 1000x486 | svg | commons:File:Super_Bowl_IX_Logo.svg | Public domain [trademarked] | #0CB4CC #6C3C0C #0CCCCC |
| `SB_LI.webp` | Super Bowl | Super Bowl LI logo | chest patch (moulded chrome) | 976x1000 | svg | en:File:Super_Bowl_LI_logo.svg | Fair use (non-free) | #3C3C3C #B4B4B4 #CCCCCC |
| `SB_LII.webp` | Super Bowl | Super Bowl LII logo | chest patch (moulded chrome) | 1000x812 | svg | en:File:Super_Bowl_LII_logo.svg | Fair use (non-free) | #E4E4E4 #B4B4B4 #9C9C9C |
| `SB_LIII.webp` | Super Bowl | Super Bowl LIII logo | chest patch (moulded chrome) | 1000x687 | svg | en:File:Super_Bowl_LIII_Logo.svg | Fair use (non-free) | #CCCCCC #B4B4B4 #9C9C9C |
| `SB_LIV.webp` | Super Bowl | Super Bowl LIV logo | chest patch (moulded chrome) | 1000x784 | svg | en:File:Super_Bowl_LIV.svg | Fair use (non-free) | #E4E4E4 #CCCCCC #B4B4B4 |
| `SB_LIX.webp` | Super Bowl | Super Bowl LIX logo | chest patch (moulded chrome) | 1000x818 | svg | en:File:Super_Bowl_LIX_Logo.svg | Fair use (non-free) | #9C0C3C #FC240C #6C243C |
| `SB_LV.webp` | Super Bowl | Super Bowl LV logo | chest patch (moulded chrome) | 1000x792 | svg | en:File:Super_Bowl_LV_Logo.svg | Fair use (non-free) | #E4E4E4 #CCCCCC #9C9C9C |
| `SB_LVI.webp` | Super Bowl | Super Bowl LVI logo | chest patch (moulded chrome) | 1000x765 | svg | en:File:Super_Bowl_LVI_Logo.svg | Fair use (non-free) | #546C84 #E43C3C #9CB4CC |
| `SB_LVII.webp` | Super Bowl | Super Bowl LVII logo | chest patch (moulded chrome) | 1000x702 | svg | en:File:Super_Bowl_LVII.svg | Fair use (non-free) | #3C9C9C #6CCCB4 #54B49C |
| `SB_LVIII.webp` | Super Bowl | Super Bowl LVIII logo | chest patch (moulded chrome) | 1000x740 | svg | en:File:Super_Bowl_LVIII_logo.svg | Fair use (non-free) | #6C549C #0C0C54 #CCCCCC |
| `SB_LX.webp` | Super Bowl | Super Bowl LX logo | chest patch (moulded chrome) | 1000x660 | svg | en:File:Super_Bowl_LX_Logo.svg | Fair use (non-free) | #FCFCFC #FC0CCC #CCCCCC |
| `SB_LXI.webp` | Super Bowl | Super Bowl LXI logo | chest patch (moulded chrome) | 1000x782 | svg | en:File:Super_Bowl_LXI_Logo.svg | Fair use (non-free) | #24B4B4 #0C2424 #FCFCFC |
| `SB_V.webp` | Super Bowl | Super Bowl V logo | not worn as a patch | 1000x148 | svg | commons:File:Super_Bowl_V.svg | Public domain [trademarked] | #0C549C #E42424 #FC2424 |
| `SB_VI.webp` | Super Bowl | Super Bowl VI logo | not worn as a patch | 1000x86 | thumb.php | commons:File:Super_Bowl_VI_Logo.svg | Public domain [trademarked] | #6C3C0C #FCE4B4 #FCCC9C |
| `SB_VII.webp` | Super Bowl | Super Bowl VII logo | not worn as a patch | 1000x155 | thumb.php | commons:File:Super_Bowl_VII_Logo.svg | Public domain [trademarked] | #2484CC #E42424 #0C549C |
| `SB_VIII.webp` | Super Bowl | Super Bowl VIII logo | not worn as a patch | 1000x155 | thumb.php | commons:File:Super_Bowl_VIII_Logo.svg | Public domain [trademarked] | #0C0C24 #FCFCFC #6C3C0C |
| `SB_X.webp` | Super Bowl | Super Bowl X logo | not worn as a patch | 1000x356 | thumb.php | commons:File:Super_Bowl_X.svg | Public domain [trademarked] | #0C549C #0C54B4 |
| `SB_XI.webp` | Super Bowl | Super Bowl XI logo | not worn as a patch | 1000x200 | thumb.php | commons:File:Super_Bowl_XI_Logo.svg | Public domain [trademarked] | #0C549C #FCFCFC #E42424 |
| `SB_XII.webp` | Super Bowl | Super Bowl XII logo | not worn as a patch | 1000x386 | svg | en:File:Super_Bowl_XII_Logo.svg | Fair use (non-free) | #842484 #FCE40C #FCFCFC |
| `SB_XIII.webp` | Super Bowl | Super Bowl XIII logo | not worn as a patch | 1000x478 | thumb.php | commons:File:Super_Bowl_XIII.svg | Public domain [trademarked] | #0C549C #E42424 #CC2424 |
| `SB_XIV.webp` | Super Bowl | Super Bowl XIV logo | not worn as a patch | 1000x385 | svg | commons:File:Super_Bowl_XIV_Logo.svg | Public domain [trademarked] | #FCFCFC #0C549C #E42424 |
| `SB_XIX.webp` | Super Bowl | Super Bowl XIX logo | not worn as a patch | 1000x627 | thumb.php | en:File:Super_Bowl_XIX_Logo.svg | Fair use (non-free) | #0C3C6C #B4B4CC #9C0C3C |
| `SB_XL.webp` | Super Bowl | Super Bowl XL logo | chest patch (embroidered) | 1000x548 | thumb.php | commons:File:Super_Bowl_XL.svg | Public domain [trademarked] | #CCCCCC #FCFCFC #0C0C9C |
| `SB_XLI.webp` | Super Bowl | Super Bowl XLI logo | chest patch (embroidered) | 1000x587 | svg | en:File:Super_Bowl_XLI_logo.svg | Fair use (non-free) | #FCFCFC #FC8424 #0C9CE4 |
| `SB_XLII.webp` | Super Bowl | Super Bowl XLII logo | chest patch (embroidered) | 1000x813 | svg | en:File:Super_Bowl_XLII_Logo.svg | Fair use (non-free) | #840C3C #0CB4E4 #FCFCFC |
| `SB_XLIII.webp` | Super Bowl | Super Bowl XLIII logo | chest patch (embroidered) | 1000x574 | svg | en:File:Super_Bowl_XLIII_logo.svg | Fair use (non-free) | #0C3C6C #3CB43C #0C3C84 |
| `SB_XLIV.webp` | Super Bowl | Super Bowl XLIV logo | chest patch (embroidered) | 1000x449 | svg | en:File:Super_Bowl_XLIV_logo.svg | Fair use (non-free) | #FC5424 #242454 #CC2424 |
| `SB_XLIX.webp` | Super Bowl | Super Bowl XLIX logo | chest patch (moulded chrome) | 264x291 | raster | en:File:Super_Bowl_XLIX_Logo.png | Fair use (non-free) | #E4E4E4 #CCCCCC #242424 |
| `SB_XLV.webp` | Super Bowl | Super Bowl XLV logo | chest patch (moulded chrome) | 750x1000 | svg | en:File:Super_Bowl_XLV_Logo.svg | Fair use (non-free) | #E4E4E4 #CCCCCC #B4B4B4 |
| `SB_XLVI.webp` | Super Bowl | Super Bowl XLVI logo | chest patch (moulded chrome) | 884x1000 | svg | en:File:Super_Bowl_XLVI_Logo.svg | Fair use (non-free) | #FCFCFC #CCCCCC #3C5454 |
| `SB_XLVII.webp` | Super Bowl | Super Bowl XLVII logo | chest patch (moulded chrome) | 1000x992 | svg | en:File:Super_Bowl_XLVII_logo.svg | Fair use (non-free) | #FCFCFC #E4E4E4 #3C546C |
| `SB_XLVIII.webp` | Super Bowl | Super Bowl XLVIII logo | chest patch (moulded chrome) | 1000x920 | svg | en:File:Super_Bowl_XLVIII_logo.svg | Fair use (non-free) | #3C5454 #E4E4E4 #CCCCE4 |
| `SB_XV.webp` | Super Bowl | Super Bowl XV logo | not worn as a patch | 1000x675 | thumb.php | commons:File:Super_Bowl_XV_Logo.svg | Public domain [trademarked] | #CC9C0C #84540C #843C0C |
| `SB_XVI.webp` | Super Bowl | Super Bowl XVI logo | not worn as a patch | 1000x424 | thumb.php | commons:File:Super_Bowl_XVI_Logo.svg | Public domain [trademarked] | #FCE49C #242424 #E49C0C |
| `SB_XVII.webp` | Super Bowl | Super Bowl XVII logo | not worn as a patch | 1000x431 | svg | en:File:Super_Bowl_XVII_Logo.svg | Fair use (non-free) | #0C549C #E42424 #FCFCFC |
| `SB_XVIII.webp` | Super Bowl | Super Bowl XVIII logo | not worn as a patch | 1000x501 | svg | en:File:Super_Bowl_XVIII_Logo.svg | Fair use (non-free) | #0C6CB4 #FCFCFC #E40C54 |
| `SB_XX.webp` | Super Bowl | Super Bowl XX logo | not worn as a patch | 1000x627 | thumb.php | en:File:Super_Bowl_XX_Logo.svg | Fair use (non-free) | #0C3C6C #FCFCFC #CC0C54 |
| `SB_XXI.webp` | Super Bowl | Super Bowl XXI logo | not worn as a patch | 1000x879 | svg | en:File:Super_Bowl_XXI_Logo.svg | Fair use (non-free) | #9C0C54 #0C549C #FCFCFC |
| `SB_XXII.webp` | Super Bowl | Super Bowl XXII logo | not worn as a patch | 1000x711 | thumb.php | commons:File:Super_Bowl_XXII_Logo.svg | Public domain [trademarked] | #0C3C6C #FCFCFC #E42424 |
| `SB_XXIII.webp` | Super Bowl | Super Bowl XXIII logo | not worn as a patch | 1000x454 | thumb.php | en:File:Super_Bowl_XXIII_Logo.svg | Public domain [trademarked] | #0C3C6C #E42424 #FCFCFC |
| `SB_XXIV.webp` | Super Bowl | Super Bowl XXIV logo | not worn as a patch | 1000x949 | thumb.php | commons:File:Super_Bowl_XXIV_Logo.svg | Public domain [trademarked] | #FCFCFC #0C3C6C #E42424 |
| `SB_XXIX.webp` | Super Bowl | Super Bowl XXIX logo | not worn as a patch | 836x1000 | svg | en:File:Super_Bowl_XXIX_Logo.svg | Fair use (non-free) | #5484CC #9C0C54 #FC9C54 |
| `SB_XXV.webp` | Super Bowl | Super Bowl XXV logo | chest patch (embroidered) | 891x1000 | thumb.php | commons:File:Super_Bowl_XXV.svg | Public domain [trademarked] | #0C0C84 #CCCCCC #CC240C |
| `SB_XXVI.webp` | Super Bowl | Super Bowl XXVI logo | not worn as a patch | 1000x664 | thumb.php | en:File:Super_Bowl_XXVI_logo.svg | Fair use (non-free) | #0C549C #FCFCFC #E42424 |
| `SB_XXVII.webp` | Super Bowl | Super Bowl XXVII logo | not worn as a patch | 974x1000 | thumb.php | en:File:Super_Bowl_XXVII_Logo.svg | Fair use (non-free) | #0C5484 #FCFCFC #9C2454 |
| `SB_XXVIII.webp` | Super Bowl | Super Bowl XXVIII logo | not worn as a patch | 1000x765 | thumb.php | en:File:Super_Bowl_XXVIII_logo.svg | Fair use (non-free) | #240C54 #0C84B4 #FCB43C |
| `SB_XXX.webp` | Super Bowl | Super Bowl XXX logo | not worn as a patch | 1000x511 | svg | en:File:Super_Bowl_XXX_logo.svg | Fair use (non-free) | #FCFCFC #E49C24 #240C24 |
| `SB_XXXI.webp` | Super Bowl | Super Bowl XXXI logo | not worn as a patch | 1000x832 | svg | en:File:Super_Bowl_XXXI_Logo.svg | Fair use (non-free) | #0C246C #FCB40C #843C84 |
| `SB_XXXII.webp` | Super Bowl | Super Bowl XXXII logo | chest patch (embroidered) | 1000x748 | thumb.php | en:File:Super_Bowl_XXXII_Logo.svg | Fair use (non-free) | #0C3C6C #FCB40C #FCFCFC |
| `SB_XXXIII.webp` | Super Bowl | Super Bowl XXXIII logo | chest patch (embroidered) | 1000x657 | thumb.php | en:File:Super_Bowl_XXXIII_Logo.svg | Fair use (non-free) | #0C3C6C #FCFCFC #FCB424 |
| `SB_XXXIV.webp` | Super Bowl | Super Bowl XXXIV logo | chest patch (embroidered) | 1000x977 | thumb.php | en:File:Super_Bowl_XXXIV_Logo.svg | Fair use (non-free) | #0C2454 #FCFCFC #6C3C3C |
| `SB_XXXIX.webp` | Super Bowl | Super Bowl XXXIX logo | chest patch (embroidered) | 1000x696 | svg | en:File:Super_Bowl_XXXIX_Logo.svg | Fair use (non-free) | #243C6C #FCFCFC #84B4E4 |
| `SB_XXXV.webp` | Super Bowl | Super Bowl XXXV logo | chest patch (embroidered) | 1000x958 | thumb.php | en:File:Super_Bowl_XXXV_Logo.svg | Fair use (non-free) | #CCCC9C #0C2454 #E46C0C |
| `SB_XXXVI.webp` | Super Bowl | Super Bowl XXXVI logo | chest patch (embroidered) | 1000x941 | svg | en:File:Super_Bowl_XXXVI_Logo.svg | Fair use (non-free) | #FCFCFC #B4CCCC #0C3C84 |
| `SB_XXXVII.webp` | Super Bowl | Super Bowl XXXVII logo | chest patch (embroidered) | 1000x770 | svg | en:File:Super_Bowl_XXXVII_Logo.svg | Fair use (non-free) | #0C2454 #FCFCFC #FCCC0C |
| `SB_XXXVIII.webp` | Super Bowl | Super Bowl XXXVIII logo | chest patch (embroidered) | 1000x897 | thumb.php | en:File:Super_Bowl_XXXVIII_Logo.svg | Fair use (non-free) | #0C243C #FCCC0C #FCFCFC |
| `TG_patch.webp` | Thanksgiving | Thanksgiving patch | chest patch (embroidered), an option for every team | 1000x992 | cut out of the supplied picture |  | Fair use (non-free), picture supplied by the project owner, 2026-12-22 | #F39A14 #2A2426 |
| `nike_swoosh.png` | NFL / Nike | Nike swoosh | jersey/pants (apparel mark) | 1024x365 | svg | commons:File:Logo_NIKE.svg | Public domain [trademarked] | #0C0C0C |

## Notes on specific files

- `<TEAM>_word` is the club's official wordmark (Wikimedia `<Team> wordmark.svg`, PD-textlogo). For stacked wordmarks `<TEAM>_word_city` / `_word_name` are the two lines cropped from the same artwork (e.g. `CIN_word_name` = BENGALS, `ARI_word_city` = ARIZONA). `TEN_word` and `TB_word` could not be split: the small top line touches the tall letters of the second line.
- Wordmarks are drawn in the club colours (some two-tone: Ravens black + gold outline, Dolphins aqua + orange, Chargers navy + gold underline). For one-colour use the runtime tint `KEY@#hex`.
- `LAR` is the current Rams primary (LA monogram); `LAR_ram` is the 2000-2016 ram head; the 2026 horn mark has no clean Wikimedia source (see below).
- `NE_pat` replaces the old sheet crop with the SVG of the same Pat Patriot mark; `NYJ_word` replaces the old file with the SVG render of the same wordmark (`NYJ_word_plain` is the plainer JETS lettering, `NYJ_1978` the 1978-97 JETS mark).
- `NE_ne` and `CLE_elf` are raster-only sources (496x362 and 147x168 px, never upscaled): the elf is soft when drawn large.
- Low-res legacy crops (`*_tb`, `BAL_dark`, `NYJ_classic`, `NYJ_plane`, `PIT_crest`) come from the Commons uniform sheets (100-300 px); they were cleaned (stray fragments of neighbouring marks removed, edge colours bled from solid pixels) but cannot be sharper than the sheet.
- `PHI_tb`, `DEN_tb`, `ATL_tb` and `TB_tb` were re-cut from the full-size sheets with `research/recut_marks.py` (Oct 2026): `TB_tb` had been cut from a downscaled copy (now 285x303, was 176x186); `PHI_tb` had lost its black outlines and the football to the background removal (the sleeve edge clips the eagle on the sheet itself); `DEN_tb` and `ATL_tb` lose the blue/red helmet-colour fringe. `JAX_tb`, `MIA_tb`, `NYJ_classic` and `PIT_crest` are already at the sheet's native resolution and a re-cut was no better. Searched again: Commons/en.wikipedia have no standalone file of any of these marks (only the Pittsburgh city arms, a different drawing from the Steelers crest, and unrelated JETS wordmarks).

## Not found (no clean Wikimedia source)

- **Rams 2026 ram-horn helmet/sleeve mark**: Wikimedia only has the LA monogram, the 2000-16 ram head and the horn-helmet drawing. `ramhorn()` in teams.js stays as the fallback.
- **Steelers steelmark alone** (three hypocycloids, no ring/text) for the helmet: only the ringed "Steelers" logo (`PIT`) and the older "Steel" ring are on Wikimedia; the ring cannot be removed without redrawing.
- **Ravens** shield patch and the 2026 redesign secondary marks (`BAL_dark` is the only extra, from the sheet); **Bears** "GSH" sleeve patch; **Titans** 2026 secondary (flaming T / sleeve marks); **Falcons** 2026 redesign secondary marks; **Commanders** alt marks; **Giants** capital "NY"; **Dolphins** alternate dolphin; **Saints** alt; **Vikings** horn; **Seahawks** alternates; **Eagles** Kelly-green throwback eagle, **Broncos** 1968 "D", **Bucs** Bucco Bruce, **Jaguars** 1995 mark, **Dolphins** 1966 throwback dolphin, **Steelers** 1933 crest, **Jets** classic oval and Gotham plate, **Falcons** 1966: no standalone file, only crops of the uniform sheets (130-300 px, see the notes above).
- **Typeset text that is not a mark** (needs no image): "BILLS MAFIA", "GO BILLS", "H-TOWN", "WE ARE ALL PATRIOTS", "DIRTY BIRDS", "GO FINS!" etc.
- Colts jerseys, Raiders, Cowboys etc. have no extra secondary marks on Wikimedia beyond those listed.

