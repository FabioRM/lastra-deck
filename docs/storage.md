# Storage on this PC

In **Settings → General → Storage map**, choose a folder or a drive root. The map uses the logical length of each file, which can differ from allocated space on compressed, sparse or deduplicated storage. The rectangles show the largest direct children. Select one to read its size. Below the map, the folder and file rankings cover the full traversal. Parent and nested folder sizes overlap.

The read-only scan skips symbolic links, junctions and entries on other devices. It can count multiple hard links separately. Access errors appear in the skipped count. A scan that reaches 250,000 entries or the depth limit of 64 is marked partial. Select a smaller folder for more detail. Closing the dialog stops the scan. The editor does not save the file list.

## Cleanup

Choosing a folder never grants removal rights over its contents. Separate review buttons inspect the following fixed locations.

- **Temporary files** on Windows covers regular `.tmp` files directly inside the current user’s local Temp directory, untouched for at least 14 days.
- **pip cache** covers hashed response files and bodies under pip’s local `http-v2` cache, untouched for at least 60 days. A later installation may need to download the data again.

Each review covers up to 20,000 entries and lists at most 500 candidates. Review the paths and select **Review and recycle**. The native confirmation shows the folder, file count and byte total. The review expires after two minutes. Lastra rechecks file identity, timestamps and size, skips links and changed files, and uses [Electron’s trash operation](https://www.electronjs.org/docs/latest/api/shell#shelltrashitempath). Failed moves have no permanent deletion fallback. The result shows moved bytes and the observed change in free space separately. Other disk activity can affect that change. Emptying the Recycle Bin is left to you.

## Developer storage

Choose **Developer storage** for a fresh inventory. The report uses the configured local Docker engine, registered [WSL disk locations](https://learn.microsoft.com/en-us/windows/wsl/disk-space), common Docker Desktop VHDX locations and the local Ollama, Hugging Face and LM Studio model caches. The model scan checks up to 50,000 entries per location. Virtual disk file sizes can include Docker layers or cache reported elsewhere. Do not add these figures together.

WSL distributions stay in their current state. Moved or inaccessible disks may have no reading. Models, virtual disks, containers and volumes have no removal controls here.

For Docker cleanup, first enable controls on the local context in the Docker view, then refresh **Developer storage**. Choose either [unused images including tagged images](https://docs.docker.com/reference/cli/docker/image/prune/) or [unused build cache](https://docs.docker.com/reference/cli/docker/builder/prune/). Confirm each operation separately. The displayed inventory total includes items still in use. Docker makes the final eligibility decision. These operations are irreversible and may increase later pull or build times.

Lastra checks the local context, engine identity and selected inventory again before sending the corresponding [Docker Engine prune request](https://github.com/moby/moby/blob/v27.5.1/api/swagger.yaml). The result reports the space reclaimed by the engine. If a request times out, refresh before trying again. An accepted engine operation may finish after the dialog closes.
