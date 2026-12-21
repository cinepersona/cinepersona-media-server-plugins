using System;
using System.Collections.Generic;
using System.Linq;
using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.CinePersona.Configuration;

public class PluginConfiguration : BasePluginConfiguration
{
    public string ApiKey { get; set; } = string.Empty;

    public string ServerUrl { get; set; } = "https://cinepersona.com";

    public bool ReverseSyncEnabled { get; set; } = true;

    public bool MediaLibrarySyncEnabled { get; set; } = true;

    public string SyncUserId { get; set; } = string.Empty;

    public bool InitialSyncCompleted { get; set; }

    public DateTime? LastSyncAt { get; set; }

    public string LastSyncUserId { get; set; } = string.Empty;

    /// <summary>
    /// Each Jellyfin account owns its own CinePersona connection.
    /// The legacy single-user fields above are retained for migration.
    /// </summary>
    public List<UserSyncProfile> UserProfiles { get; set; } = new();

    /// <summary>
    /// The web client writes user ids without dashes, the server formats them with dashes.
    /// </summary>
    public static bool IsSameUser(string? left, string? right)
    {
        return Guid.TryParse(left, out var leftId) && Guid.TryParse(right, out var rightId)
            ? leftId == rightId
            : string.Equals(left?.Trim(), right?.Trim(), StringComparison.OrdinalIgnoreCase);
    }

    public UserSyncProfile? FindUserProfile(string userId)
    {
        var normalizedUserId = (userId ?? string.Empty).Trim();
        if (normalizedUserId.Length == 0)
        {
            return null;
        }

        return (UserProfiles ?? new List<UserSyncProfile>())
            .FirstOrDefault(profile => profile is not null
                && IsSameUser(profile.UserId, normalizedUserId));
    }

    public UserSyncProfile? GetOrCreateUserProfile(string userId)
    {
        var normalizedUserId = (userId ?? string.Empty).Trim();
        if (normalizedUserId.Length == 0)
        {
            return null;
        }

        UserProfiles ??= new List<UserSyncProfile>();
        var profile = FindUserProfile(normalizedUserId);
        if (profile is not null)
        {
            return profile;
        }

        profile = new UserSyncProfile { UserId = normalizedUserId };
        UserProfiles.Add(profile);
        return profile;
    }

    public IEnumerable<UserSyncProfile> GetConfiguredUserProfiles()
    {
        // Migrate the old configuration lazily. This only applies when the
        // old setting explicitly named its target user, never to all users.
        UserProfiles ??= new List<UserSyncProfile>();
        if (!string.IsNullOrWhiteSpace(ApiKey) && !string.IsNullOrWhiteSpace(SyncUserId)
            && !UserProfiles.Any(profile => profile is not null
                && IsSameUser(profile.UserId, SyncUserId)))
        {
            UserProfiles.Add(new UserSyncProfile
            {
                UserId = SyncUserId.Trim(),
                ApiKey = ApiKey.Trim(),
                Enabled = true,
                InitialSyncCompleted = InitialSyncCompleted,
                LastSyncAt = LastSyncAt
            });
        }

        foreach (var profile in UserProfiles)
        {
            // Older versions could save one user twice, with and without dashes. Use the profile that plays use.
            if (profile is not null && !string.IsNullOrWhiteSpace(profile.UserId)
                && ReferenceEquals(FindUserProfile(profile.UserId), profile))
            {
                yield return profile;
            }
        }
    }
}

public class UserSyncProfile
{
    public string UserId { get; set; } = string.Empty;

    public string ApiKey { get; set; } = string.Empty;

    public bool Enabled { get; set; } = true;

    public bool InitialSyncCompleted { get; set; }

    public DateTime? LastSyncAt { get; set; }

    public DateTime? LastMediaLibrarySyncAt { get; set; }

    public string LastMediaLibraryHash { get; set; } = string.Empty;
}
