"""파일 크기를 합산하고 링크를 거부합니다. 파일을 열거나 변경하지 않습니다."""
import json
import os
import stat
import sys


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
        first = os.lstat(path)
    except FileNotFoundError:
        return 0
    if is_link(first):
        raise ValueError('TEST_STORAGE_LINK: 시험 저장 링크는 따라가지 않습니다')
    if not stat.S_ISDIR(first.st_mode):
        return first.st_size
    total = 0
    pending = [path]
    while pending:
        current = pending.pop()
        try:
            with os.scandir(current) as entries:
                for entry in entries:
                    try:
                        info = entry.stat(follow_symlinks=False)
                    except FileNotFoundError:
                        continue
                    if is_link(info):
                        raise ValueError('TEST_STORAGE_LINK: 시험 저장 링크는 따라가지 않습니다')
                    if stat.S_ISDIR(info.st_mode):
                        pending.append(entry.path)
                    else:
                        total += info.st_size
        except FileNotFoundError:
            continue
    return total


if __name__ == '__main__':
    try:
        value = logical_bytes(sys.argv[1])
        print(json.dumps({'format': 'enterprise-storage-scan/1', 'logicalBytes': value}))
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
