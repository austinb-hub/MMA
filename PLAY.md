# Play in five minutes

**There is a shorter way:** once the website is switched on ([README.md](README.md#put-it-on-the-web-free-no-server), three clicks on GitHub, free) nobody needs any of this. The rest of this page runs the game from your own computer instead.

You need one computer to run the game and one more person anywhere. Your friend installs nothing: they open a link.

## Start it

1. **Get Node.js**, the free program that runs the game: [nodejs.org/en/download](https://nodejs.org/en/download), the version marked **LTS**. Skip this if you have it.
2. **Get the game**: on [its GitHub page](https://github.com/austinb-hub/MMA), the green **Code** button, **Download ZIP**. Unpack it (Windows: right-click, **Extract All**).
3. **Double-click** in the unpacked folder:

   | | |
   |---|---|
   | Windows | `play-windows.bat` (if a blue box appears: **More info**, **Run anyway**) |
   | Mac | `play-mac.command` (if it is blocked: **System Settings**, **Privacy & Security**, **Open Anyway**, then double-click again) |
   | Linux | `play-linux.sh` |

4. The first start takes a minute or two. It asks once whether it may download **cloudflared**, a small free program from Cloudflare that gives the game a public address. Press Enter for yes. If your firewall asks about Node, allow it.
5. The window shows **one link**, already copied. **Send it to your friend.** Your own browser opens by itself. When your friend opens the link you are both in.

Then: choose fighters and press **Ready**. Afterwards **Rematch** or **Change fighters**. Keep the window open and the computer awake. The link changes every time you start the game.

If the internet drops, the fight waits 20 seconds. Reloading the page brings you back into it.

## Controls

The screen always shows what you can do, with the key. Play **Learn to fight** first: six short lessons.

| Left hand | | Right hand | |
|---|---|---|---|
| `W` `A` `S` `D` | Move | `J` / `K` | Lead / rear punch |
| `Space` | Hold: guard. Tap: parry | `U` / `I` | Lead / rear kick |
| `Shift` + direction | Slip, pull back, duck | `L` hold | Aim at the body |
| `Q` hold | More power, more risk | `;` hold | Hook, elbow, teep, knee |
| `E` | Explode | `H` | Tie up, take down, advance (`L` + `H`: shoot for the legs) |
| `F` | Sprawl, let go, get up | `Y` | Submission |

`Esc` pauses. A gamepad works too. Every key can be changed under **Controls**.

## What you both need

- A computer with a keyboard or gamepad. Not a phone.
- **Chrome** or **Edge**, up to date. Firefox and Safari should work but were never tried.
- A graphics chip of the last ten years. The game finds the right picture by itself. If it still stutters: **Settings**, **Picture quality**, **Lightest**, and plug the laptop in.
- Ordinary broadband. Cable is better than Wi-Fi. Best when you live within about 3,000 km of each other; the number in the top left corner is the delay, and under 100 ms feels right.

## Without your computer

- **Render, free**: the **Deploy to Render** button in [README.md](README.md#put-it-on-the-internet). Nothing to install, and the address stays the same.
- **GitHub Codespaces, free hours every month**: also there.

## When something is wrong

| You see | Do this |
|---|---|
| "This link works on your home network only" | The window says why. Try once more; on a school, company or hotel network use Render instead |
| Your friend's page does not open | Is your window still open and showing the same link? Send the newest one |
| "That room already has two people in it" | An old tab still holds a seat. Close it, reload |
| "Chrome has turned 3D graphics off" | Follow the steps on that screen. Closing every browser window and opening it again is usually enough |
| Jerky, or blows change after they land | The delay is high. Close downloads and video calls, use a cable |
| "The packages could not be installed" | Check the connection, move the folder out of OneDrive or iCloud, start again |
| No sound | Click once into the page |
