// The iPhone app around ../../android/runner/main.cpp: reads Documents/job.txt (one argument per
// line: plan, threads, key=value ...), measures and writes Documents/out.jsonl, then ends, so every
// job is a process of its own. Paths in a job are relative to Documents. It uses no microphone and
// no network.
#import <UIKit/UIKit.h>

#include <cstdio>
#include <fstream>
#include <string>
#include <thread>
#include <unistd.h>
#include <vector>

int speed_main(int argc, char** argv);
extern "C" int thermal_state() { return static_cast<int>(NSProcessInfo.processInfo.thermalState); }

static void run_job() {
    std::ifstream file("job.txt");
    std::vector<std::string> args{"TWSpeed"};
    for (std::string line; std::getline(file, line);) if (!line.empty()) args.push_back(line);
    file.close();
    unlink("job.txt");
    unlink("out.jsonl");
    std::freopen("out.part", "w", stdout);
    // Pauses happen in the open app, because the iPhone locks itself without one.
    int waited = 0;
    for (const auto& arg : args) if (arg.starts_with("rest=")) waited = std::stoi(arg.substr(5));
    sleep(waited);
    for (; thermal_state() > 0 && waited < 600; waited += 5) sleep(5);
    UIDevice* device = UIDevice.currentDevice;
    std::printf("{\"event\":\"device\",\"model\":\"%s\",\"system\":\"%s\",\"battery\":%.2f,\"charging\":%s,\"lowPower\":%s,"
                "\"memoryGb\":%.1f,\"cooledSeconds\":%d}\n",
                [NSProcessInfo.processInfo.environment[@"SIMULATOR_MODEL_IDENTIFIER"] ?: @"device" UTF8String],
                device.systemVersion.UTF8String, device.batteryLevel, device.batteryState >= UIDeviceBatteryStateCharging ? "true" : "false",
                NSProcessInfo.processInfo.lowPowerModeEnabled ? "true" : "false", NSProcessInfo.processInfo.physicalMemory / 1073741824.0, waited);
    std::vector<char*> argv;
    for (auto& arg : args) argv.push_back(arg.data());
    speed_main(static_cast<int>(argv.size()), argv.data());
    std::fflush(stdout);
    std::rename("out.part", "out.jsonl");
    std::_Exit(0);
}

// iOS 27 ends apps without scenes.
@interface Scene : UIResponder <UIWindowSceneDelegate>
@property(nonatomic) UIWindow* window;
@end

@implementation Scene
- (void)scene:(UIScene*)scene willConnectToSession:(UISceneSession*)session options:(UISceneConnectionOptions*)options {
    const bool job = access("job.txt", F_OK) == 0;
    UILabel* label = [UILabel new];
    label.text = job ? @"TW Speed\n\nmeasuring, please leave this open" : @"TW Speed\n\nno job";
    label.numberOfLines = 0;
    label.textAlignment = NSTextAlignmentCenter;
    label.textColor = UIColor.grayColor;
    label.backgroundColor = UIColor.blackColor;
    UIViewController* controller = [UIViewController new];
    controller.view = label;
    self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene*)scene];
    self.window.rootViewController = controller;
    [self.window makeKeyAndVisible];
    // One second for the launch to settle; user-initiated, as work a person waits for.
    if (job) dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC), dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{ run_job(); });
}
@end

@interface App : UIResponder <UIApplicationDelegate>
@end

@implementation App
- (BOOL)application:(UIApplication*)application didFinishLaunchingWithOptions:(NSDictionary*)options {
    application.idleTimerDisabled = YES;
    UIDevice.currentDevice.batteryMonitoringEnabled = YES;
    chdir(NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES).firstObject.UTF8String);
    return YES;
}
- (UISceneConfiguration*)application:(UIApplication*)application configurationForConnectingSceneSession:(UISceneSession*)session options:(UISceneConnectionOptions*)options {
    UISceneConfiguration* configuration = [[UISceneConfiguration alloc] initWithName:nil sessionRole:session.role];
    configuration.delegateClass = Scene.class;
    return configuration;
}
@end

int main(int argc, char** argv) {
    @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass(App.class)); }
}
