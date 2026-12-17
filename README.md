# SovaVis projects

Each project has its tickets, group chat, meetings, questions and files in one window. Messages, voice notes, tickets and questions are translated between French and English.

Node 24, one dependency, SQLite on disk. No build step. How to use the app: [Read me.txt](Read%20me.txt).

## Run it on your computer

```
npm install
npm start
```

Then open http://localhost:4300/. On Windows you can double-click `Start chat.bat` instead.

`npm test` runs the automatic checks.

## Put it on Railway

1. **New Project > GitHub repo**, and choose this repository. Railway lists repositories of the GitHub account its app is installed on, so the owner of the repository has to allow it.
2. Service > **Settings**: choose the region closest to your users (EU West, Amsterdam, for France). Do this before adding the volume.
3. Right-click the empty canvas (or press Ctrl+K), add a **volume**, choose this service, and set the mount path to `/data`. Everything the app keeps is in here. Until there is a volume, the app refuses to start.
4. Service > **Variables**:

   | Name | Value |
   | --- | --- |
   | `TEAM_PASSWORD` | A long password you make up. You type it once, to become the owner of the app |
   | `GROQ_API_KEY` | Your Groq key |
   | `ELEVENLABS_API_KEY` | Your ElevenLabs key |
   | `ANTHROPIC_API_KEY` | Optional: your Claude key |
   | `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | `10`, so the app can finish saving before an update |

5. Service > **Settings**: add an HTTP healthcheck with the path `/health`.
6. Press **Deploy**.
7. Service > **Settings > Networking > Generate Domain**.
8. Open the address, create your account, and choose "Yes, I'm the owner" with the `TEAM_PASSWORD`. From then on nobody can sign up: you create the other accounts in Settings.
9. Open the volume > **Backups**, and turn on a daily backup.

Keep it at one replica: the data is one SQLite file on one volume. Each push to `main` deploys again, with a short pause while the volume moves over.

Optional: `DAILY_LIMIT`, the most translations a day (3000). Railway sets `PORT` and the volume's path; don't set `HOST`, `DATA_DIR` or `TRUST_PROXY` there.
