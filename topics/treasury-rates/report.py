"""保留原来的国债传导模板及命令行入口。"""
from pipeline.ui import MACRO, asset, template

html = template(MACRO, asset('macro.html'))

if __name__ == '__main__':
    from update import main
    main()
