"""독립 디렉터리를 병렬로 전량 검사하며 링크를 따라가지 않습니다."""
import json
import os
from queue import Queue
import stat
import sys
from threading import Event, Thread


def is_link(info):
    return stat.S_ISLNK(info.st_mode) or getattr(info, 'st_reparse_tag', 0) in {
        getattr(stat, 'IO_REPARSE_TAG_SYMLINK', 0xA000000C),
        getattr(stat, 'IO_REPARSE_TAG_MOUNT_POINT', 0xA0000003),
    }


def logical_bytes(root):
    path = os.path.abspath(root)
    if os.name == 'nt' and not path.startswith('\\\\?\\'):
        path = '\\\\?\\UNC\\' + path[2:] if path.startswith('\\\\') else '\\\\?\\' + path
    try:
        info = os.lstat(path)
    except FileNotFoundError:
        return 0
    if is_link(info):
        raise ValueError('TEST_STORAGE_LINK: 시험 저장 링크는 따라가지 않습니다')
    if not stat.S_ISDIR(info.st_mode):
        return info.st_size
    queue = Queue()
    queue.put(path)
    failed = Event()
    errors, totals = [], []

    def worker():
        total = 0
        while True:
            directory = queue.get()
            try:
                if directory is None:
                    totals.append(total)
                    return
                if failed.is_set():
                    continue
                try:
                    with os.scandir(directory) as entries:
                        for entry in entries:
                            try:
                                current = entry.stat(follow_symlinks=False)
                            except FileNotFoundError:
                                continue
                            if is_link(current):
                                raise ValueError('TEST_STORAGE_LINK: 시험 저장 링크는 따라가지 않습니다')
                            if stat.S_ISDIR(current.st_mode):
                                queue.put(entry.path)
                            else:
                                total += current.st_size
                except FileNotFoundError:
                    pass
            except Exception as error:
                errors.append(error)
                failed.set()
            finally:
                queue.task_done()

    threads = [Thread(target=worker, daemon=True) for _ in range(16)]
    for thread in threads:
        thread.start()
    queue.join()
    for _ in threads:
        queue.put(None)
    for thread in threads:
        thread.join()
    if errors:
        raise errors[0]
    return sum(totals)


if __name__ == '__main__':
    try:
        print(json.dumps({'format': 'enterprise-storage-scan/1', 'root': os.path.abspath(sys.argv[1]), 'logicalBytes': logical_bytes(sys.argv[1])}))
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
