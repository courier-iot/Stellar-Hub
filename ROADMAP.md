# Stellar Hub roadmap

Ideas saved for later. Nothing here is built yet.

## Planned
- [ ] **Home-screen widget.** A tiny live window of the resident on the phone's home screen (Hub Connect S).
- [ ] **Blender models.** Replace the block models one by one (see MODELS.md).
- [ ] **Station training module.** A second Orbital Station upgrade: fine-tune a small add-on to the model on the resident's own journals and life story, so it truly changes over time (only offered on PCs with a strong NVIDIA card).

- [ ] **Pet host computer.** A second computer on Tailscale runs the pets' small model, so pet work doesn't touch the main PC at all.

## Planned next (v0.14.0)
- [ ] Real training: a LoRA adapter trained on the resident's journals, life story, passed challenges and machines. Ollama loads it; older versions are kept so you can roll back. Training lives in its own folder (PyTorch), on the RTX 2060 machine, with a slow CPU overnight fallback. It uses the v0.13.3 training controls: only reviewed/allowed items, corrections first, the exam as the gate, automatic rollback.

## Later
- [ ] Pet host computer: a second machine on Tailscale that runs the pets (or training).
- [ ] Home-screen widget for Hub Connect S.

## Done
- v0.17.0: the play-by-play (every step of every turn, with its reasons and reactions) on the dashboard and in the app
- v0.16.0: 3D colony (shared viewer for the dashboard and the app, Blender model support), flat town with roads, every building built and open from the start
- v0.13.3: whole-life memory recall, the library's manual shelf, Docker checks, economy tracker, training controls and exam, automatic tests, 20-minute turns
- v0.13.2: usernames, more than one phone, roles
- v0.13.0: Mechanical Workshop and machines, weekly coding and machine goals with auto-tested challenges, your own goals, real-world project plans, the skill notebook, space weather, idle animations, traffic and building life, accessories and paint jobs, 12-minute turns
- v0.12.0: the Upper Street, Department Store, 64 set curios, Stellar Museum, four new pets with skill levels, the Monitor
- v0.11.0: pets and the Pet Shop: six species, one trained job each, needs and strain, rescue or fines, debt, lifespans, spare-hardware runner
- v0.10.0: tabbed dashboard, building and plant manuals, voice (spoken logs, daily radio show, chat voice) sent to the phone, decorating every building, visitors, room moods, photo album, gifts, music taste and listening together with Stellar Disc
- v0.9.0: follow the resident inside all 16 buildings, enter/exit animations, phone music through Stellar Disc
- v0.8.2: update manager with verified downloads, security hardening, safer settings, Ollama start-up fixes
- v0.8.0: Curio Exchange (sell, wanted board, trade-ups, auctions), descriptions for all 128 curios, the resident's own notes on first finds
- v0.7.0: hobbies with skill levels, Starlight Gallery, Low-G Park, Radio Studio, Orbital Station (testing), astronomy, 128 curios, puzzles and chess with you, 4-floor Home Dome showcase, weekly digest, memory search, photo mode, personality traits
- v0.6.0: Windows installer and Windows support
- v0.5.0: choosing building plots, nightly backups, start with the PC, sleep and dreams, day/night, live chat, emotes, space events, milestones
- v0.4.0: questions, phone notifications, Credit Vault economy, Greenhouse, Radio Tower, Archive Vault, Spaceport expeditions, Fabrication Hangar, setup script
- v0.3.0: 16-bit space colony on desktop and phone, Nova Salon, Tailscale pairing
- v0.2.0: memory, reflection, Library, Uplink Café, Relay Post, dashboard
