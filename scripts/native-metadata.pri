# Read component provenance from the same lock in a checkout and a source archive.
source_lock = $$clean_path($$PWD/../docs/sources.lock.json)
source_json = $$cat($$source_lock, blob)
!parseJson(source_json, pinned): error(Cannot read $$source_lock)
QMAKE_INTERNAL_INCLUDED_FILES += $$source_lock

component = $$relative_path($$_PRO_FILE_PWD_, $$PWD/..)
for(index, pinned.repositories._KEYS_) {
    entry = pinned.repositories.$${index}
    entry_path = $$eval($${entry}.path)
    equals(entry_path, $$component) {
        GIT_COMMIT_ID = $$eval($${entry}.commit)
        GIT_COMMIT_DATE = $$eval($${entry}.commitDate)
        GIT_BRANCH = $$eval($${entry}.releaseTag)
        COMMITS = $$eval($${entry}.commitsSinceTag)
        break()
    }
}

!contains(GIT_COMMIT_ID, "^[a-f0-9]{40}$"): error(Missing pinned commit for $$component)
isEmpty(GIT_COMMIT_DATE): error(Missing commit date for $$component)
!equals(GIT_BRANCH, release_$${MAJOR}.$${MINOR}): error(Release tag mismatch for $$component)
!contains(COMMITS, "^[0-9]+$"): error(Missing commit count for $$component)
SHORTHASH = $$str_member($$GIT_COMMIT_ID, 0, 6)
BUILDDATE = $$pinned.snapshotDate

win32-msvc*: QMAKE_LFLAGS_RELEASE += /Brepro
