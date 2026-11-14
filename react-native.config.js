module.exports = {
    assets: ['./src/assets/fonts'],
    dependencies: {
        // QR scanning (receipt rating): iOS scans with VisionCamera's built-in
        // Apple object output, which Android does not have. Android uses this
        // ML Kit add-on; leaving it out of iOS keeps the large GoogleMLKit pod
        // out of the iOS app. See src/features/rating/useQrScannerOutput.ts.
        'react-native-vision-camera-barcode-scanner': {
            platforms: { ios: null },
        },
    },
};
