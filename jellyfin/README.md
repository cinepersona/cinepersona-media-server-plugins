# Jellyfin.Plugin.CinePersona

Native Jellyfin server plugin that syncs watched movies, TV episode progress, ratings and short reviews with [CinePersona](https://cinepersona.com). For features, screenshots and the Emby and Plex versions, see the [main README](../README.md) ([简体中文](../README.zh-CN.md)).

## What is synced

- **Movies**: logged when playback reaches 80%, when marked as watched, or when rated.
- **TV episodes**: playback progress and watched status, matched by TVDB ID. Seasons, music, books and other types are ignored.
- **From CinePersona**: watched status and ratings are copied back every 6 hours. This can be turned off in the settings.
- **Owned films** (optional): public movie IDs and video quality only, never the server address or keys.

Films watched before the plugin was installed are not sent.

The movie page in Jellyfin Web also gets a rating button for a score and a short review. Reviews are not stored in Jellyfin, and the movie page never receives the API key. Phone and TV apps do not show this button.

## Install

1. In Jellyfin, open **Dashboard → Plugins → Repositories** and add `https://cinepersona.com/jellyfin.json`.
2. Install **CinePersona** from the catalog and restart Jellyfin. You can also install a ZIP from [Releases](https://github.com/cinepersona/cinepersona-media-server-plugins/releases) by hand.
3. Open a movie page, reload it once and click **Connect**, or enter an API key in the plugin settings. The key needs `sync.write`, plus `library.read` to copy records back from CinePersona.

Settings and dialogs are in English, or in Chinese when Jellyfin Web is shown in Chinese.

## Build

```bash
dotnet build Jellyfin.Plugin.CinePersona/Jellyfin.Plugin.CinePersona.csproj -c Release
```

Every release has two packages, and Jellyfin picks the right one by `targetAbi`:

| Package | Built with | For |
| :--- | :--- | :--- |
| `x.y.z.0` | .NET 8, Jellyfin 10.10.7 | 10.10.x |
| `x.y.z.1` | .NET 9, Jellyfin 10.11.0 | 10.11 and later, including 12.x |

One package cannot cover both, because Jellyfin 10.11 moved the `User` entity to another assembly. Before a release, run `tests/e2e/jellyfin.py` against real servers.
