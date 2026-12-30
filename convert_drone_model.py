import os
from ultralytics import YOLO

def main():
    model_path = os.path.join('public', 'models', 'best.pt')
    if not os.path.exists(model_path):
        print(f"Error: {model_path} not found!")
        return

    print(f"Loading YOLO model from {model_path}...")
    model = YOLO(model_path)
    print(f"Model classes: {model.names}")

    print("Exporting to ONNX format (imgsz=640, opset=12)...")
    exported_path = model.export(format='onnx', imgsz=640, dynamic=False, opset=12)
    print(f"Successfully exported to: {exported_path}")

if __name__ == '__main__':
    main()
