#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static NSString *const GameName = @"德州扑克";

static NSMenu *addMenu(NSString *title) {
    NSMenuItem *item = [NSApp.mainMenu addItemWithTitle:title action:NULL keyEquivalent:@""];
    item.submenu = [[NSMenu alloc] initWithTitle:title];
    return item.submenu;
}

@interface GameApp : NSObject <NSApplicationDelegate, WKNavigationDelegate>
@property(strong) NSWindow *window;
@property(strong) WKWebView *web;
@property(copy) NSString *snapshot;
@end

@implementation GameApp

- (void)makeMenus {
    NSApp.mainMenu = [[NSMenu alloc] init];
    NSMenu *app = addMenu(GameName);
    [app addItemWithTitle:@"隐藏德州扑克" action:@selector(hide:) keyEquivalent:@"h"];
    [app addItem:[NSMenuItem separatorItem]];
    [app addItemWithTitle:@"退出德州扑克" action:@selector(terminate:) keyEquivalent:@"q"];

    NSMenu *game = addMenu(@"牌局");
    [game addItemWithTitle:@"新牌局…" action:@selector(newTable:) keyEquivalent:@"n"].target = self;
    [game addItemWithTitle:@"关闭窗口" action:@selector(performClose:) keyEquivalent:@"w"];

    NSMenu *edit = addMenu(@"编辑");
    [edit addItemWithTitle:@"撤销" action:@selector(undo:) keyEquivalent:@"z"];
    [edit addItemWithTitle:@"重做" action:@selector(redo:) keyEquivalent:@"Z"];
    [edit addItem:[NSMenuItem separatorItem]];
    [edit addItemWithTitle:@"剪切" action:@selector(cut:) keyEquivalent:@"x"];
    [edit addItemWithTitle:@"拷贝" action:@selector(copy:) keyEquivalent:@"c"];
    [edit addItemWithTitle:@"粘贴" action:@selector(paste:) keyEquivalent:@"v"];
    [edit addItemWithTitle:@"全选" action:@selector(selectAll:) keyEquivalent:@"a"];

    NSMenu *window = addMenu(@"窗口");
    [window addItemWithTitle:@"最小化" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    [window addItemWithTitle:@"缩放" action:@selector(performZoom:) keyEquivalent:@""];
    [window addItemWithTitle:@"恢复默认大小" action:@selector(resetSize:) keyEquivalent:@"0"].target = self;
    NSApp.windowsMenu = window;
}

- (void)newTable:(id)sender {
    [self.web evaluateJavaScript:@"window.openSetup?.()" completionHandler:nil];
}

- (void)sizeWindowOnScreen:(NSScreen *)screen {
    NSRect area = screen.visibleFrame;
    NSRect minimum = [self.window frameRectForContentRect:NSMakeRect(0, 0, 600, 370)];
    NSSize size = NSMakeSize(MIN(area.size.width, MAX(minimum.size.width, floor(screen.frame.size.width / 2))),
                             MIN(area.size.height, MAX(minimum.size.height, floor(screen.frame.size.height / 2))));
    if (self.snapshot) {
        int w, h;
        NSString *viewport = [NSUserDefaults.standardUserDefaults stringForKey:@"-size"];
        if (viewport && sscanf(viewport.UTF8String, "%dx%d", &w, &h) == 2 && w >= 548 && h >= 342) {
            size = [self.window frameRectForContentRect:NSMakeRect(0, 0, w, h)].size;
        }
    }
    NSRect frame = NSMakeRect(round(NSMidX(area) - size.width / 2), round(NSMidY(area) - size.height / 2),
                              size.width, size.height);
    [self.window setFrame:frame display:YES];
}

- (void)resetSize:(id)sender {
    if (!(self.window.styleMask & NSWindowStyleMaskFullScreen)) {
        [self sizeWindowOnScreen:self.window.screen ?: NSScreen.mainScreen];
    }
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    [self makeMenus];
    NSApp.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    self.window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 600, 370)
        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                  NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable
        backing:NSBackingStoreBuffered defer:NO];
    self.window.title = GameName;
    self.window.releasedWhenClosed = NO;
    self.window.restorable = NO;
    self.window.contentMinSize = NSMakeSize(548, 342);
    self.window.backgroundColor = [NSColor colorWithSRGBRed:0.04 green:0.18 blue:0.14 alpha:1];
    NSScreen *screen = NSScreen.mainScreen;
    for (NSScreen *candidate in NSScreen.screens) {
        if (NSPointInRect(NSEvent.mouseLocation, candidate.frame)) {
            screen = candidate;
            break;
        }
    }
    [self sizeWindowOnScreen:screen];

    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.preferences.javaScriptCanOpenWindowsAutomatically = NO;
    if (self.snapshot) config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    self.web = [[WKWebView alloc] initWithFrame:self.window.contentView.bounds configuration:config];
    self.web.navigationDelegate = self;
    self.web.underPageBackgroundColor = self.window.backgroundColor;
    self.window.contentView = self.web;
    if (self.snapshot) {
        [self.window orderBack:nil];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 20 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            fprintf(stderr, "Snapshot timed out\n");
            exit(1);
        });
    } else {
        [self.window makeKeyAndOrderFront:nil];
        if (@available(macOS 14.0, *)) [NSApp activate];
        else [NSApp activateIgnoringOtherApps:YES];
    }
    NSURL *entry = [NSBundle.mainBundle URLForResource:@"index" withExtension:@"html" subdirectory:@"web"];
    [self.web loadFileURL:entry allowingReadAccessToURL:entry.URLByDeletingLastPathComponent];
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    decisionHandler(action.request.URL.isFileURL ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}

// QA only. Capture the page in a temporary WebKit session without changing the player's preferences.
- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    if (!self.snapshot) return;
    NSString *delay = [NSUserDefaults.standardUserDefaults stringForKey:@"-delay"];
    NSTimeInterval seconds = delay ? MAX(0, MIN(delay.doubleValue, 15)) : 2;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, seconds * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        [webView takeSnapshotWithConfiguration:nil completionHandler:^(NSImage *image, NSError *error) {
            if (!image) {
                NSLog(@"Snapshot failed: %@", error);
                exit(1);
            }
            NSBitmapImageRep *bitmap = [NSBitmapImageRep imageRepWithData:image.TIFFRepresentation];
            NSData *png = [bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
            NSError *failure = nil;
            if (![png writeToFile:self.snapshot options:NSDataWritingAtomic error:&failure]) {
                NSLog(@"Snapshot failed: %@", failure);
                exit(1);
            }
            printf("Viewport %.0fx%.0f, PNG %ldx%ld\n", NSWidth(webView.bounds), NSHeight(webView.bounds),
                   (long)bitmap.pixelsWide, (long)bitmap.pixelsHigh);
            exit(0);
        }];
    });
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender {
    return YES;
}

- (BOOL)applicationSupportsSecureRestorableState:(NSApplication *)app {
    return YES;
}
@end

int main(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        // NSApplication's delegate is weak. Hold it for the entire event loop.
        __attribute__((objc_precise_lifetime)) GameApp *delegate = [GameApp new];
        delegate.snapshot = [NSUserDefaults.standardUserDefaults stringForKey:@"-snapshot"];
        [NSApp setActivationPolicy:delegate.snapshot ? NSApplicationActivationPolicyAccessory
                                                    : NSApplicationActivationPolicyRegular];
        NSApp.delegate = delegate;
        [NSApp run];
    }
    return 0;
}
