# Docker Dash database recovery

In a standalone deployment, open **System → Backup** and choose **Restore Database**. Select a SQLite backup or an encrypted database copy. The uploader accepts up to 16 GiB and submits chunks sequentially. Incomplete uploads expire after one hour without progress. The server verifies the database structure and migrations before preparing the activation. It reserves free space for staging and a recovery snapshot.

The operation displays upload, validation, and restart separately. **Restored** means the application reached startup on the new database. If startup stops before confirmation, the next start reinstates the previous SQLite database. Keep the application restart policy enabled. A manually stopped service must be started for recovery to proceed. Successful restores leave a **Pre-restore copy** in **Local database copies**. Manual backups and recovery snapshots are outside the daily rotation.

The automatic daily job keeps the newest three local daily files across the two formats once a new copy is complete. Encryption uses BACKUP_ENCRYPTION_KEY when configured. Retain the instance ENCRYPTION_KEY separately if you need to recover integrations, API credentials, or trusted host access from the database.

For HA, stop all replicas and use a coordinated offline restore. Test the chosen snapshot and keys in an isolated instance first. Preserve the running database and volume before replacing any files. Start one replica and verify login and integrations before starting the rest.

For databases run by a managed container, use database-native backups whenever possible. A live file archive can capture inconsistent application data, and the stopped-container check covers Docker consumers observed before and after the archive. Coordinate any external writers separately.
