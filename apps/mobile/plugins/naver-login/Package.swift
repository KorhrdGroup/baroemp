// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "BaroNaverLogin",
    platforms: [.iOS(.v15)],
    products: [
        .library(name: "BaroNaverLogin", targets: ["BaroNaverLoginPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0"),
        .package(url: "https://github.com/naver/naveridlogin-sdk-ios-swift", .upToNextMajor(from: "5.2.1"))
    ],
    targets: [
        .target(
            name: "BaroNaverLoginPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "NidThirdPartyLogin", package: "naveridlogin-sdk-ios-swift")
            ],
            path: "ios/Sources/BaroNaverLoginPlugin")
    ]
)
