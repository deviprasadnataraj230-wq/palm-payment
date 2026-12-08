import cv2
import numpy as np
import torch
import torchvision.models as models
import torchvision.transforms as transforms
from PIL import Image
from io import BytesIO
from sklearn.metrics.pairwise import cosine_similarity
import logging
import os
import mediapipe as mp

# Set up logging for debugging
logging.basicConfig(level=logging.DEBUG, format='%(asctime)s %(levelname)s %(message)s')

# Load pre-trained ResNet18 model
def get_model():
    model = models.resnet18(weights=models.ResNet18_Weights.IMAGENET1K_V1)
    # Remove the final classification layer to get feature embeddings
    model = torch.nn.Sequential(*list(model.children())[:-1])
    model.eval()  # Set model to evaluation mode
    return model

# Singleton model instance
_model = None

def get_model_instance():
    global _model
    if _model is None:
        _model = get_model()
    return _model

def extract_palm_with_mediapipe(img):
    """Extract a palm mask and crop using the MediaPipe Tasks API."""
    from pathlib import Path
    from mediapipe.tasks.python import BaseOptions, vision

    if img is None or img.size == 0:
        return None, None
    rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    rgb = np.ascontiguousarray(rgb)
    model_path = Path(__file__).resolve().with_name("hand_landmarker.task")
    options = vision.HandLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path)),
        running_mode=vision.RunningMode.IMAGE,
        num_hands=1,
        min_hand_detection_confidence=0.5,
        min_hand_presence_confidence=0.5,
    )
    with vision.HandLandmarker.create_from_options(options) as detector:
        result = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
    if not result.hand_landmarks:
        return None, None
    hand = result.hand_landmarks[0]
    h, w = img.shape[:2]
    points = np.array([(hand[i].x * w, hand[i].y * h) for i in (0, 1, 2, 5, 9, 13, 17)])
    if not np.isfinite(points).all():
        return None, None
    pad = max(2, int(0.12 * max(np.ptp(points[:, 0]), np.ptp(points[:, 1]))))
    x0 = max(0, int(np.floor(points[:, 0].min())) - pad)
    x1 = min(w, int(np.ceil(points[:, 0].max())) + pad + 1)
    y0 = max(0, int(np.floor(points[:, 1].min())) - pad)
    y1 = min(h, int(np.ceil(points[:, 1].max())) + pad + 1)
    if x1 <= x0 or y1 <= y0:
        return None, None
    mask = np.zeros((h, w), dtype=np.uint8)
    mask[y0:y1, x0:x1] = 255
    return mask, img[y0:y1, x0:x1].copy()


def process_palm_lines(img, palm_mask=None):
    """
    Process palm image to highlight palm lines in the palm region only, using MediaPipe for palm detection.
    """
    if palm_mask is None:
        palm_mask, _ = extract_palm_with_mediapipe(img)
    if palm_mask is None:
        return np.zeros_like(img)
    # Enhance contrast and detect lines only in palm region
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8))
    clahe_img = clahe.apply(gray)
    edges = cv2.Canny(clahe_img, 30, 100)
    kernel2 = np.ones((2, 2), np.uint8)
    dilated = cv2.dilate(edges, kernel2, iterations=1)
    main_lines = cv2.morphologyEx(dilated, cv2.MORPH_CLOSE, kernel2, iterations=1)
    secondary_lines = cv2.subtract(dilated, main_lines)
    color_img = np.zeros_like(img)
    color_img[(main_lines > 0) & (palm_mask > 0)] = [0, 0, 255]
    color_img[(secondary_lines > 0) & (palm_mask > 0)] = [0, 255, 0]
    palm_region = cv2.bitwise_and(img, img, mask=palm_mask)
    color_img = cv2.add(color_img, palm_region)
    return color_img

def preprocess_palm_image(image_data):
    """
    Preprocess the palm image for feature extraction, using only the palm region (background removed) via MediaPipe.
    Args:
        image_data (numpy.ndarray): Raw image data
    Returns:
        tuple: (torch.Tensor: Preprocessed image tensor, 
                numpy.ndarray: Original image, 
                numpy.ndarray: Processed image with highlighted palm lines)
    """
    # Decode the image
    original_img = cv2.imdecode(image_data, cv2.IMREAD_COLOR)
    if original_img is None:
        raise ValueError("Failed to decode image")
    # Use MediaPipe to extract palm
    palm_mask, palm_crop = extract_palm_with_mediapipe(original_img)
    if palm_mask is None or palm_crop is None or palm_crop.size == 0:
        raise ValueError("No palm detected in image")
    # Resize to standard size (224x224 for ResNet)
    palm_crop = cv2.resize(palm_crop, (224, 224))
    img_pil = Image.fromarray(cv2.cvtColor(palm_crop, cv2.COLOR_BGR2RGB))
    preprocess = transforms.Compose([
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])
    img_tensor = preprocess(img_pil)
    img_tensor = img_tensor.unsqueeze(0)
    # For visualization, use process_palm_lines
    processed_img = process_palm_lines(original_img.copy(), palm_mask=palm_mask)
    return img_tensor, original_img, processed_img

def extract_features(img_tensor):
    """
    Extract feature embeddings from the preprocessed palm image
    
    Args:
        img_tensor (torch.Tensor): Preprocessed image tensor
        
    Returns:
        numpy.ndarray: Feature embedding vector
    """
    model = get_model_instance()
    
    # Disable gradient computation for inference
    with torch.no_grad():
        features = model(img_tensor)
    
    # Flatten the features
    features = features.squeeze().flatten().numpy()
    
    return features

def calculate_cosine_similarity(embedding1, embedding2):
    """
    Calculate cosine similarity between two embeddings
    
    Args:
        embedding1 (numpy.ndarray): First feature embedding
        embedding2 (numpy.ndarray): Second feature embedding
        
    Returns:
        float: Cosine similarity score (0-1)
    """
    # Reshape embeddings to 2D arrays required by sklearn
    embedding1_reshaped = embedding1.reshape(1, -1)
    embedding2_reshaped = embedding2.reshape(1, -1)
    
    # Calculate cosine similarity
    similarity = cosine_similarity(embedding1_reshaped, embedding2_reshaped)
    
    return similarity[0][0]

def verify_palm_identity(palm_embedding, claimed_user_id, all_palm_prints, threshold=0.90):
    """
    Strictly verify that the palm print belongs to the claimed user only, by comparing only with the claimed user's registered palm prints.
    Args:
        palm_embedding (numpy.ndarray): Extracted palm embedding
        claimed_user_id (int): User ID claiming to be the owner of the palm print
        all_palm_prints (list): List of palm print database records to check against
        threshold (float): Similarity threshold for authentication
    Returns:
        tuple: (bool, float, int, str) - (is_authenticated, highest_similarity, matched_user_id, error_message)
    """
    if not all_palm_prints:
        logging.error("No registered palm prints found.")
        return False, 0, None, "No registered palm prints found"
    
    if claimed_user_id is None:
        logging.error("No user ID provided.")
        return False, 0, None, "No user ID provided"
    
    # Only compare with the claimed user's palm prints
    user_palm_prints = [p for p in all_palm_prints if p.user_id == claimed_user_id]
    if not user_palm_prints:
        logging.error(f"No palm prints registered for user {claimed_user_id}.")
        return False, 0, None, "No palm prints registered for this user"
    
    highest_similarity = 0
    matched_user_id = claimed_user_id
    is_authenticated = False
    for palm_print in user_palm_prints:
        stored_embedding = np.array(palm_print.get_embedding())
        similarity = calculate_cosine_similarity(palm_embedding, stored_embedding)
        logging.debug(f"Similarity with user {claimed_user_id}: {similarity:.4f}")
        if similarity > highest_similarity:
            highest_similarity = similarity
    
    logging.info(f"Claimed user {claimed_user_id} similarity: {highest_similarity:.4f}")
    if highest_similarity >= threshold:
        is_authenticated = True
        return is_authenticated, highest_similarity, claimed_user_id, "Authentication successful"
    else:
        return False, highest_similarity, claimed_user_id, "Palm print does not match registered palm"

def get_hand_type(palm_embedding):
    """
    Determine if the palm is from left or right hand based on embedding features.
    This is a simplified version - you should implement a more sophisticated method.
    """
    # This is a placeholder - implement actual hand type detection
    # You might want to use specific features or a separate classifier
    return "right"  # or "left"
