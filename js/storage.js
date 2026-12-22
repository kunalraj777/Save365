(function (global) {
  "use strict";

  const STORAGE_KEY = "save365_app_data";
  const SCHEMA_VERSION = 1;
  const BACKUP_FORMAT = "save365-backup";
  const BACKUP_VERSION = 1;
  const ONBOARDING_VERSION = 2;

  function defaultPreferences(selectedYear = new Date().getFullYear(), onboardingComplete = false) {
    return {
      selectedYear,
      theme: "system",
      gridView: "amount",
      animationsEnabled: true,
      privacyEnabled: false,
      hapticsEnabled: true,
      reminder: { enabled: false, time: "09:00", lastReminderDate: null },
      profile: { name: "", onboardingComplete },
      onboarding: { version: 0, completed: false }
    };
  }

  function createEmptyData(selectedYear = new Date().getFullYear()) {
    return {
      schemaVersion: SCHEMA_VERSION,
      revision: 0,
      transactions: [],
      achievementMetadata: [],
      preferences: defaultPreferences(selectedYear),
      lastUpdatedAt: null
    };
  }

  function isValidYear(year) {
    return Number.isInteger(year) && year >= 1 && year <= 9999;
  }

  function isValidReminderDate(value) {
    return value === null || isValidDateString(value);
  }

  function normalizePreferences(preferences, errors) {
    const defaults = defaultPreferences(new Date().getFullYear(), true);
    if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) {
      errors.push("Saved preferences are invalid.");
      return defaults;
    }

    const normalized = { ...defaults };
    if (!isValidYear(preferences.selectedYear)) {
      errors.push("The selected challenge year is invalid.");
    } else {
      normalized.selectedYear = preferences.selectedYear;
    }
    if (["light", "dark", "system"].includes(preferences.theme)) {
      normalized.theme = preferences.theme;
    } else if (preferences.theme !== undefined) {
      errors.push("The saved theme is invalid.");
    }
    if (["amount", "date", "monthly"].includes(preferences.gridView)) {
      normalized.gridView = preferences.gridView;
    } else if (preferences.gridView !== undefined) {
      errors.push("The saved grid view is invalid.");
    }
    if (typeof preferences.animationsEnabled === "boolean") {
      normalized.animationsEnabled = preferences.animationsEnabled;
    } else if (preferences.animationsEnabled !== undefined) {
      errors.push("The animation preference is invalid.");
    }

    if (typeof preferences.privacyEnabled === "boolean") {
      normalized.privacyEnabled = preferences.privacyEnabled;
    } else if (preferences.privacyEnabled !== undefined) {
      errors.push("The privacy preference is invalid.");
    }
    if (typeof preferences.hapticsEnabled === "boolean") {
      normalized.hapticsEnabled = preferences.hapticsEnabled;
    } else if (preferences.hapticsEnabled !== undefined) {
      errors.push("The haptic-feedback preference is invalid.");
    }

    if (preferences.reminder !== undefined) {
      const reminder = preferences.reminder;
      if (!reminder || typeof reminder !== "object" || Array.isArray(reminder)
        || typeof reminder.enabled !== "boolean"
        || typeof reminder.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminder.time)
        || !isValidReminderDate(reminder.lastReminderDate ?? null)) {
        errors.push("The reminder preferences are invalid.");
      } else {
        normalized.reminder = {
          enabled: reminder.enabled,
          time: reminder.time,
          lastReminderDate: reminder.lastReminderDate ?? null
        };
      }
    }

    if (preferences.profile !== undefined) {
      const profile = preferences.profile;
      if (!profile || typeof profile !== "object" || Array.isArray(profile)
        || typeof profile.name !== "string" || Array.from(profile.name).length > 80
        || typeof profile.onboardingComplete !== "boolean") {
        errors.push("The profile preferences are invalid.");
      } else {
        normalized.profile = {
          name: profile.name.trim().replace(/\s+/gu, " "),
          onboardingComplete: profile.onboardingComplete
        };
      }
    }
    if (preferences.onboarding !== undefined) {
      const onboarding = preferences.onboarding;
      if (!onboarding || typeof onboarding !== "object" || Array.isArray(onboarding)
        || !Number.isInteger(onboarding.version) || onboarding.version < 0
        || onboarding.version > ONBOARDING_VERSION
        || typeof onboarding.completed !== "boolean") {
        errors.push("The onboarding preferences are invalid.");
      } else {
        normalized.onboarding = {
          version: onboarding.version,
          completed: onboarding.completed
        };
      }
    }
    return normalized;
  }

  function isValidDateString(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    return date.getUTCFullYear() === year
      && date.getUTCMonth() === month - 1
      && date.getUTCDate() === day;
  }

  function isValidTimestamp(value) {
    if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
      return false;
    }
    try {
      return new Date(value).toISOString() === value;
    } catch (error) {
      return false;
    }
  }

  function isLeapYear(year) {
    return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  }

  function getDaysInYear(year) {
    return isLeapYear(year) ? 366 : 365;
  }

  function normalizeTransactions(transactions) {
    const validTransactions = [];
    const errors = [];
    const transactionIds = new Set();
    const savedAmounts = new Set();

    if (!Array.isArray(transactions)) {
      return { transactions: validTransactions, errors: ["Transactions must be a list."] };
    }

    transactions.forEach((transaction, index) => {
      const location = `Transaction ${index + 1}`;
      if (!transaction || typeof transaction !== "object" || Array.isArray(transaction)) {
        errors.push(`${location} is not a valid record.`);
        return;
      }

      const { id, amount, challengeYear, savingsDate, createdAt } = transaction;
      const note = transaction.note === undefined ? "" : transaction.note;
      const source = transaction.source;
      let valid = true;

      if (typeof id !== "string" || !id.trim() || transactionIds.has(id)) {
        errors.push(`${location} has a missing or duplicate ID.`);
        valid = false;
      }
      if (!isValidYear(challengeYear)) {
        errors.push(`${location} has an invalid challenge year.`);
        valid = false;
      }
      if (!Number.isInteger(amount) || !isValidYear(challengeYear)
        || amount < 1 || amount > getDaysInYear(challengeYear)) {
        errors.push(`${location} has an invalid savings amount for its year.`);
        valid = false;
      }
      if (!isValidDateString(savingsDate)) {
        errors.push(`${location} has an invalid savings date.`);
        valid = false;
      }
      if (!isValidTimestamp(createdAt)) {
        errors.push(`${location} has an invalid creation timestamp.`);
        valid = false;
      }
      if (typeof note !== "string" || note.length > 200) {
        errors.push(`${location} has an invalid note.`);
        valid = false;
      }
      if (source !== undefined && source !== "smart-batch") {
        errors.push(`${location} has an invalid source.`);
        valid = false;
      }

      const amountKey = `${challengeYear}:${amount}`;
      if (isValidYear(challengeYear) && Number.isInteger(amount) && savedAmounts.has(amountKey)) {
        errors.push(`${location} duplicates an amount already saved for that year.`);
        valid = false;
      }

      if (!valid) {
        return;
      }

      transactionIds.add(id);
      savedAmounts.add(amountKey);
      const normalizedTransaction = {
        id,
        amount,
        challengeYear,
        savingsDate,
        createdAt,
        note
      };
      if (source !== undefined) {
        normalizedTransaction.source = source;
      }
      validTransactions.push(normalizedTransaction);
    });

    return { transactions: validTransactions, errors };
  }

  function normalizeAchievementMetadata(metadata) {
    const normalized = [];
    const errors = [];
    const keys = new Set();
    if (metadata === undefined) {
      return { metadata: normalized, errors };
    }
    if (!Array.isArray(metadata)) {
      return { metadata: normalized, errors: ["Achievement metadata must be a list."] };
    }

    metadata.forEach((record, index) => {
      const location = `Achievement metadata ${index + 1}`;
      if (!record || typeof record !== "object" || Array.isArray(record)) {
        errors.push(`${location} is not a valid record.`);
        return;
      }

      const challengeYear = record.challengeYear;
      const achievementId = record.achievementId;
      const firstObservedAt = record.firstObservedAt === undefined
        ? null
        : record.firstObservedAt;
      const celebrationAcknowledged = record.celebrationAcknowledged === undefined
        ? true
        : record.celebrationAcknowledged;
      const key = `${challengeYear}:${achievementId}`;
      let valid = true;

      if (!isValidYear(challengeYear)) {
        errors.push(`${location} has an invalid challenge year.`);
        valid = false;
      }
      if (typeof achievementId !== "string"
        || !/^[a-z0-9][a-z0-9-]*$/.test(achievementId)) {
        errors.push(`${location} has an invalid achievement ID.`);
        valid = false;
      }
      if (firstObservedAt !== null && !isValidTimestamp(firstObservedAt)) {
        errors.push(`${location} has an invalid first-observed timestamp.`);
        valid = false;
      }
      if (typeof celebrationAcknowledged !== "boolean") {
        errors.push(`${location} has an invalid celebration status.`);
        valid = false;
      }
      if (keys.has(key)) {
        errors.push(`${location} duplicates an achievement record.`);
        valid = false;
      }
      if (!valid) {
        return;
      }

      keys.add(key);
      normalized.push({
        challengeYear,
        achievementId,
        firstObservedAt,
        celebrationAcknowledged
      });
    });

    return { metadata: normalized, errors };
  }

  function migrateLegacyData(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return null;
    }
    if (value.schemaVersion !== undefined && value.schemaVersion !== 0) {
      return null;
    }

    const preferences = value.preferences && typeof value.preferences === "object"
      ? value.preferences
      : {};
    let transactions = Array.isArray(value.transactions) ? value.transactions : null;

    if (!transactions && value.transactionsByYear && typeof value.transactionsByYear === "object") {
      transactions = Object.entries(value.transactionsByYear).flatMap(([year, yearTransactions]) => {
        if (!Array.isArray(yearTransactions)) {
          return [];
        }
        return yearTransactions.map((transaction) => ({
          ...transaction,
          challengeYear: transaction.challengeYear ?? Number(year)
        }));
      });
    }

    if (!transactions) {
      return null;
    }

    return {
      schemaVersion: SCHEMA_VERSION,
      revision: 0,
      transactions,
      achievementMetadata: Array.isArray(value.achievementMetadata)
        ? value.achievementMetadata
        : [],
      preferences: {
        selectedYear: preferences.selectedYear ?? value.selectedYear ?? new Date().getFullYear(),
        theme: preferences.theme ?? value.theme ?? "light",
        gridView: preferences.gridView,
        animationsEnabled: preferences.animationsEnabled,
        reminder: preferences.reminder,
        profile: preferences.profile || { name: "", onboardingComplete: true }
      },
      lastUpdatedAt: new Date().toISOString()
    };
  }

  function validateStoredData(value) {
    const migrated = migrateLegacyData(value);
    const source = migrated || value;

    if (!source || typeof source !== "object" || Array.isArray(source)) {
      return { success: false, code: "invalid", message: "Saved data has an invalid format." };
    }
    if (source.schemaVersion !== SCHEMA_VERSION) {
      return {
        success: false,
        code: "unsupported",
        message: "This saved data was created by a newer app version and was left unchanged."
      };
    }

    const errors = [];
    if (!Number.isInteger(source.revision) || source.revision < 0) {
      errors.push("The data revision is invalid.");
    }
    if (!isValidTimestamp(source.lastUpdatedAt)) {
      errors.push("The last updated timestamp is invalid.");
    }

    const transactionResult = normalizeTransactions(source.transactions);
    errors.push(...transactionResult.errors);
    const achievementResult = normalizeAchievementMetadata(source.achievementMetadata);
    errors.push(...achievementResult.errors);

    const normalizedPreferences = normalizePreferences(source.preferences, errors);

    const data = {
      schemaVersion: SCHEMA_VERSION,
      revision: Number.isInteger(source.revision) && source.revision >= 0 ? source.revision : 0,
      transactions: transactionResult.transactions,
      achievementMetadata: achievementResult.metadata,
      preferences: normalizedPreferences,
      lastUpdatedAt: isValidTimestamp(source.lastUpdatedAt) ? source.lastUpdatedAt : null
    };

    return {
      success: true,
      data,
      writable: errors.length === 0,
      migrated: Boolean(migrated),
      message: errors.length ? errors.join(" ") : ""
    };
  }

  function getLocalStorage() {
    try {
      if (!global.localStorage) {
        return { success: false, code: "unavailable" };
      }
      return { success: true, storage: global.localStorage };
    } catch (error) {
      return { success: false, code: "unavailable", cause: error };
    }
  }

  function loadApplicationData() {
    const storageResult = getLocalStorage();
    if (!storageResult.success) {
      return {
        success: false,
        exists: false,
        writable: false,
        code: "unavailable",
        message: "Device storage is unavailable. Your changes cannot be saved.",
        data: createEmptyData()
      };
    }

    try {
      const rawData = storageResult.storage.getItem(STORAGE_KEY);
      if (rawData === null) {
        return {
          success: true,
          exists: false,
          writable: true,
          message: "",
          data: createEmptyData()
        };
      }

      let parsed;
      try {
        parsed = JSON.parse(rawData);
      } catch (error) {
        return {
          success: false,
          exists: true,
          writable: false,
          code: "corrupt",
          message: "Your saved data could not be loaded. The original data was preserved.",
          data: createEmptyData()
        };
      }

      const result = validateStoredData(parsed);
      if (!result.success) {
        return {
          ...result,
          exists: true,
          writable: false,
          data: createEmptyData()
        };
      }

      if (result.migrated && result.writable) {
        try {
          storageResult.storage.setItem(STORAGE_KEY, JSON.stringify(result.data));
        } catch (error) {
          return {
            success: true,
            exists: true,
            writable: false,
            code: "write",
            message: "Older saved data was loaded but could not be upgraded. It was left unchanged.",
            data: result.data
          };
        }
      }

      return {
        success: true,
        exists: true,
        writable: result.writable,
        code: result.writable ? null : "invalid",
        message: result.writable
          ? ""
          : "Some saved data could not be verified. The original was preserved and saving is temporarily disabled.",
        details: result.message,
        data: result.data
      };
    } catch (error) {
      return {
        success: false,
        exists: true,
        writable: false,
        code: "unavailable",
        message: "Your saved data could not be loaded. Device storage is unavailable.",
        data: createEmptyData()
      };
    }
  }

  function saveApplicationData({
    transactions,
    preferences,
    revision,
    achievementMetadata = []
  }) {
    const storageResult = getLocalStorage();
    if (!storageResult.success) {
      return { success: false, code: "unavailable" };
    }

    try {
      const rawData = storageResult.storage.getItem(STORAGE_KEY);
      let latest = createEmptyData();
      if (rawData !== null) {
        let parsed;
        try {
          parsed = JSON.parse(rawData);
        } catch (error) {
          return { success: false, code: "corrupt" };
        }
        const validation = validateStoredData(parsed);
        if (!validation.success || !validation.writable) {
          return { success: false, code: validation.code || "invalid" };
        }
        latest = validation.data;
      }

      if (revision !== latest.revision) {
        return { success: false, code: "conflict", data: latest };
      }

      const candidate = {
        schemaVersion: SCHEMA_VERSION,
        revision: latest.revision + 1,
        transactions,
        achievementMetadata,
        preferences,
        lastUpdatedAt: new Date().toISOString()
      };
      const validation = validateStoredData(candidate);
      if (!validation.success || !validation.writable) {
        return { success: false, code: "invalid" };
      }

      storageResult.storage.setItem(STORAGE_KEY, JSON.stringify(validation.data));
      return { success: true, data: validation.data };
    } catch (error) {
      return {
        success: false,
        code: error && error.name === "QuotaExceededError" ? "quota" : "write"
      };
    }
  }

  function loadSavingsTransactions() {
    const result = loadApplicationData();
    return { ...result, transactions: result.data.transactions };
  }

  function saveSavingsTransactions(transactions, { preferences, revision }) {
    return saveApplicationData({ transactions, preferences, revision });
  }

  function loadUserPreferences() {
    const result = loadApplicationData();
    return { ...result, preferences: result.data.preferences };
  }

  function saveUserPreferences(preferences, { transactions, revision }) {
    return saveApplicationData({ transactions, preferences, revision });
  }

  function createBackup(data, createdAt = new Date().toISOString()) {
    const validation = validateStoredData(data);
    if (!validation.success || !validation.writable || !isValidTimestamp(createdAt)) {
      return { success: false, code: "invalid" };
    }
    return {
      success: true,
      backup: {
        format: BACKUP_FORMAT,
        backupVersion: BACKUP_VERSION,
        backupCreatedAt: createdAt,
        appData: validation.data
      }
    };
  }

  function validateBackup(backup) {
    if (!backup || typeof backup !== "object" || Array.isArray(backup)
      || backup.format !== BACKUP_FORMAT || backup.backupVersion !== BACKUP_VERSION
      || !isValidTimestamp(backup.backupCreatedAt)) {
      return { success: false, code: "unsupported", message: "This is not a supported Save365 backup." };
    }
    const validation = validateStoredData(backup.appData);
    if (!validation.success || !validation.writable) {
      return {
        success: false,
        code: validation.code || "invalid",
        message: validation.message || "The backup contains invalid or unsupported data."
      };
    }
    return { success: true, data: validation.data, backupCreatedAt: backup.backupCreatedAt };
  }

  function replaceApplicationData(backup, expectedRevision) {
    const backupResult = validateBackup(backup);
    if (!backupResult.success) {
      return backupResult;
    }
    const storageResult = getLocalStorage();
    if (!storageResult.success) {
      return { success: false, code: "unavailable" };
    }

    try {
      const rawData = storageResult.storage.getItem(STORAGE_KEY);
      let latest = createEmptyData();
      if (rawData !== null) {
        let parsed;
        try {
          parsed = JSON.parse(rawData);
        } catch (error) {
          return { success: false, code: "corrupt" };
        }
        const currentValidation = validateStoredData(parsed);
        if (!currentValidation.success || !currentValidation.writable) {
          return { success: false, code: currentValidation.code || "invalid" };
        }
        latest = currentValidation.data;
      }
      if (latest.revision !== expectedRevision) {
        return { success: false, code: "conflict" };
      }

      const candidate = {
        ...backupResult.data,
        revision: latest.revision + 1,
        lastUpdatedAt: new Date().toISOString()
      };
      const validation = validateStoredData(candidate);
      if (!validation.success || !validation.writable) {
        return { success: false, code: validation.code || "invalid" };
      }
      storageResult.storage.setItem(STORAGE_KEY, JSON.stringify(validation.data));
      return { success: true, data: validation.data };
    } catch (error) {
      return { success: false, code: error && error.name === "QuotaExceededError" ? "quota" : "write" };
    }
  }

  global.Save365Storage = Object.freeze({
    STORAGE_KEY,
    SCHEMA_VERSION,
    BACKUP_FORMAT,
    BACKUP_VERSION,
    createEmptyData,
    loadApplicationData,
    saveApplicationData,
    createBackup,
    validateBackup,
    replaceApplicationData,
    loadSavingsTransactions,
    saveSavingsTransactions,
    loadUserPreferences,
    saveUserPreferences
  });
})(window);
