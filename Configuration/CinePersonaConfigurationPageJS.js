define([], function () {
    return function (page) {
        var pluginUniqueId = "f62e8471-469b-43d8-b57f-f4a4d7d10001";
        var form;
        var mainApiKeyInput;
        var reverseSyncInput;
        var mediaLibrarySyncInput;
        var profilesContainer;
        var addProfileButton;
        var saveButton;
        var status;
        var initialized = false;
        var mediaUsers = [];

        // English unless the server's web interface is shown in Chinese.
        function tr(zh, en) {
            var lang = document.documentElement.getAttribute("lang") || navigator.language || "";
            return /^zh/i.test(lang) ? zh : en;
        }

        function initialize() {
            if (initialized) {
                return;
            }

            form = page.querySelector("#cinepersonaConfigurationForm");
            mainApiKeyInput = page.querySelector("#txtApiKey");
            reverseSyncInput = page.querySelector("#chkReverseSync");
            mediaLibrarySyncInput = page.querySelector("#chkMediaLibrarySync");
            profilesContainer = page.querySelector("#cinepersonaProfiles");
            addProfileButton = page.querySelector("#btnAddProfile");
            saveButton = page.querySelector("#btnSave");
            status = page.querySelector("#cinepersonaSaveStatus");

            if (!form || !mainApiKeyInput || !profilesContainer) {
                return;
            }

            initialized = true;
            Array.prototype.forEach.call(page.querySelectorAll("[data-zh]"), function (node) { node.textContent = tr(node.getAttribute("data-zh"), node.textContent); });
            form.addEventListener("submit", submit);
            if (addProfileButton) {
                addProfileButton.addEventListener("click", function () {
                    addProfileRow({ UserId: "", ApiKey: "", Enabled: true });
                });
            }
            load();
        }

        function setStatus(message, state) {
            if (!status) {
                return;
            }

            status.textContent = message || "";
            status.setAttribute("data-state", state || "");
        }

        function getUsers() {
            if (window.ApiClient && typeof ApiClient.getUsers === "function") {
                return Promise.resolve(ApiClient.getUsers()).then(function (users) {
                    return Array.isArray(users) ? users : (users && Array.isArray(users.Items) ? users.Items : []);
                });
            }
            var url = window.ApiClient && typeof ApiClient.getUrl === "function" ? ApiClient.getUrl("Users") : "/Users";
            var token = window.ApiClient && typeof ApiClient.accessToken === "function" ? ApiClient.accessToken() : "";
            return fetch(url, { headers: token ? { "X-Emby-Token": token } : {}, credentials: "same-origin" })
                .then(function (response) { return response.ok ? response.json() : []; })
                .then(function (users) { return Array.isArray(users) ? users : (users && Array.isArray(users.Items) ? users.Items : []); })
                .catch(function () { return []; });
        }

        function userId(user) {
            return user && (user.Id || user.id) ? String(user.Id || user.id) : "";
        }

        function userName(user) {
            return user && (user.Name || user.name) ? String(user.Name || user.name) : tr("未命名用户", "Unnamed user");
        }

        function currentUserId() {
            if (window.ApiClient && typeof ApiClient.getCurrentUserId === "function") {
                return ApiClient.getCurrentUserId() || "";
            }
            return "";
        }

        function normalizedProfiles(config) {
            var profiles = Array.isArray(config.UserProfiles) ? config.UserProfiles.slice() : [];
            if (config.ApiKey && config.SyncUserId && !profiles.some(function (profile) {
                return profile && String(profile.UserId || profile.userId || "").toLowerCase() === String(config.SyncUserId).toLowerCase();
            })) {
                profiles.push({
                    UserId: config.SyncUserId,
                    ApiKey: config.ApiKey,
                    Enabled: true,
                    InitialSyncCompleted: !!config.InitialSyncCompleted,
                    LastSyncAt: config.LastSyncAt || null
                });
            }
            return profiles;
        }

        function sameUser(left, right) {
            return String(left || "").replace(/-/g, "").toLowerCase() === String(right || "").replace(/-/g, "").toLowerCase();
        }

        function keepSyncState(saved, profile) {
            // Same user and key: keep the sync progress stored by the server, or it starts over.
            var old = (saved || []).filter(function (item) { return item && sameUser(item.UserId, profile.UserId) && item.ApiKey === profile.ApiKey; })[0];
            var merged = old ? Object.assign({}, old, profile) : profile;
            if (merged.Enabled === undefined) { merged.Enabled = true; }
            return merged;
        }

        function findProfile(profiles, userIdValue) {
            return (profiles || []).find(function (profile) {
                return profile && sameUser(profile.UserId || profile.userId, userIdValue);
            });
        }

        function createElement(tagName, className, text) {
            var element = document.createElement(tagName);
            if (className) {
                element.className = className;
            }
            if (text) {
                element.textContent = text;
            }
            return element;
        }

        function addUserOption(select, selectedId) {
            var found = false;
            mediaUsers.forEach(function (user) {
                var id = userId(user);
                if (!id) {
                    return;
                }
                var option = createElement("option", "", userName(user));
                option.value = id;
                if (sameUser(id, selectedId)) {
                    option.selected = true;
                    found = true;
                }
                select.appendChild(option);
            });
            if (selectedId && !found) {
                var legacyOption = createElement("option", "", tr("已保存用户（", "Saved user (") + selectedId + tr("）", ")"));
                legacyOption.value = selectedId;
                legacyOption.selected = true;
                select.appendChild(legacyOption);
            }
            if (!selectedId) {
                select.insertBefore(createElement("option", "", tr("选择媒体服务器用户", "Choose a user")), select.firstChild);
                select.firstChild.value = "";
                select.firstChild.disabled = true;
                select.firstChild.selected = true;
            }
        }

        function addProfileRow(profile) {
            if (!profilesContainer) {
                return;
            }
            var row = createElement("div", "cinepersonaProfileRow");
            var select = createElement("select", "cinepersonaProfileUser");
            var key = createElement("input", "cinepersonaProfileKey");
            var enabledLabel = createElement("label", "cinepersonaProfileEnabled");
            var enabled = document.createElement("input");
            var remove = createElement("button", "raised button-submit cinepersonaRemoveProfile", tr("移除", "Remove"));

            select.required = true;
            addUserOption(select, profile.UserId || profile.userId || "");
            key.type = "password";
            key.autocomplete = "new-password";
            key.placeholder = profile.ApiKey ? tr("已配置，留空保持不变", "Already set; leave empty to keep it") : "cpk_…";
            key.value = "";
            key.setAttribute("data-existing-key", profile.ApiKey || profile.apiKey || "");
            enabled.type = "checkbox";
            enabled.checked = profile.Enabled !== false && profile.enabled !== false;
            enabledLabel.appendChild(enabled);
            enabledLabel.appendChild(document.createTextNode(tr("启用", "Enabled")));
            remove.type = "button";
            remove.addEventListener("click", function () {
                row.remove();
                renderEmptyState();
            });

            row.appendChild(select);
            row.appendChild(key);
            row.appendChild(enabledLabel);
            row.appendChild(remove);
            profilesContainer.appendChild(row);
            renderEmptyState();
        }

        function renderEmptyState() {
            if (!profilesContainer) {
                return;
            }
            var empty = profilesContainer.querySelector(".cinepersonaProfileEmpty");
            var hasRows = profilesContainer.querySelector(".cinepersonaProfileRow");
            if (!hasRows && !empty) {
                profilesContainer.appendChild(createElement("div", "cinepersonaProfileEmpty", tr("尚未配置用户。点击“添加用户”开始。", "No other users yet. Use “Add user” to start.")));
            } else if (hasRows && empty) {
                empty.remove();
            }
        }

        function renderProfiles(profiles) {
            if (!profilesContainer) {
                return;
            }
            profilesContainer.innerHTML = "";
            (profiles || []).forEach(addProfileRow);
            renderEmptyState();
        }

        function collectProfiles() {
            var rows = profilesContainer ? profilesContainer.querySelectorAll(".cinepersonaProfileRow") : [];
            var profiles = [];
            var userIds = {};
            for (var i = 0; i < rows.length; i++) {
                var user = rows[i].querySelector(".cinepersonaProfileUser");
                var key = rows[i].querySelector(".cinepersonaProfileKey");
                var enabled = rows[i].querySelector("input[type=checkbox]");
                var id = user ? String(user.value || "").trim() : "";
                var apiKey = key ? String(key.value || "").trim() : "";
                var existingKey = key ? key.getAttribute("data-existing-key") || "" : "";
                if (!id) {
                    throw new Error(tr("请选择每条配置对应的媒体服务器用户。", "Choose a user for every row."));
                }
                if (userIds[id.toLowerCase()]) {
                    throw new Error(tr("同一个用户不能重复配置。", "The same user cannot be added twice."));
                }
                if (!apiKey) {
                    apiKey = existingKey;
                }
                if (!apiKey) {
                    throw new Error(tr("请为“", "Enter an API key for “") + (user.options[user.selectedIndex] ? user.options[user.selectedIndex].text : id) + tr("”填写 API Key。", "”."));
                }
                userIds[id.toLowerCase()] = true;
                profiles.push({ UserId: id, ApiKey: apiKey, Enabled: !enabled || enabled.checked });
            }
            return profiles;
        }

        function load() {
            if (!mainApiKeyInput) {
                return;
            }

            Promise.all([ApiClient.getPluginConfiguration(pluginUniqueId), getUsers()]).then(function (values) {
                var config = values[0] || {};
                mediaUsers = values[1] || [];
                var profiles = normalizedProfiles(config);
                var mainUserId = currentUserId() || config.SyncUserId || "";
                var mainProfile = findProfile(profiles, mainUserId);
                var existingKey = mainProfile ? (mainProfile.ApiKey || mainProfile.apiKey || "") : (!config.SyncUserId || sameUser(config.SyncUserId, mainUserId) ? (config.ApiKey || "") : "");
                mainApiKeyInput.value = "";
                mainApiKeyInput.placeholder = existingKey ? tr("已配置，留空保持不变", "Already set; leave empty to keep it") : "cpk_…";
                mainApiKeyInput.setAttribute("data-existing-key", existingKey);
                if (reverseSyncInput) {
                    reverseSyncInput.checked = config.ReverseSyncEnabled !== false;
                }
                if (mediaLibrarySyncInput) {
                    mediaLibrarySyncInput.checked = config.MediaLibrarySyncEnabled !== false;
                }
                renderProfiles(profiles.filter(function (profile) {
                    return !mainUserId || !sameUser(profile.UserId || profile.userId, mainUserId);
                }));
            }).catch(function (error) {
                console.error("CinePersona settings could not be loaded", error);
                setStatus(tr("读取配置失败，请刷新后重试。", "Could not load the settings. Refresh the page and try again."), "error");
            });
        }

        function submit(event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }

            if (!mainApiKeyInput) {
                return false;
            }

            if (saveButton) {
                saveButton.disabled = true;
            }
            setStatus(tr("正在保存…", "Saving…"), "saving");

            ApiClient.getPluginConfiguration(pluginUniqueId).then(function (config) {
                var mainKey = String(mainApiKeyInput.value || "").trim() || mainApiKeyInput.getAttribute("data-existing-key") || "";
                var mainUserId = currentUserId() || config.SyncUserId || "";
                if (!mainKey) {
                    throw new Error(tr("请填写主账号 API Key。", "Enter the API key of the main account."));
                }
                if (!mainUserId) {
                    throw new Error(tr("无法识别当前管理员账号，请刷新页面后重试。", "Could not identify the current administrator. Refresh the page and try again."));
                }
                if (reverseSyncInput) {
                    config.ReverseSyncEnabled = reverseSyncInput.checked;
                }
                if (mediaLibrarySyncInput) {
                    config.MediaLibrarySyncEnabled = mediaLibrarySyncInput.checked;
                }
                var profiles = collectProfiles().filter(function (profile) {
                    return !sameUser(profile.UserId, mainUserId);
                });
                profiles.push({ UserId: mainUserId, ApiKey: mainKey });
                config.ApiKey = mainKey;
                config.SyncUserId = mainUserId;
                config.UserProfiles = profiles.map(function (profile) { return keepSyncState(config.UserProfiles, profile); });
                return ApiClient.updatePluginConfiguration(pluginUniqueId, config);
            }).then(function () {
                setStatus(tr("已保存，插件会使用新配置。", "Saved. The plugin now uses the new settings."), "success");
            }).catch(function (error) {
                console.error("CinePersona settings could not be saved", error);
                setStatus(error && error.message ? error.message : tr("保存失败，请检查配置后重试。", "Could not save. Check the settings and try again."), "error");
            }).then(function () {
                if (saveButton) {
                    saveButton.disabled = false;
                }
            });

            return false;
        }

        page.addEventListener("viewshow", function () { if (initialized) { load(); } else { initialize(); } });
        initialize();
    };
});
